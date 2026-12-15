import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import { config } from '../config';

// Photo storage. The browser never sends image bytes through API Gateway:
// it asks for a presigned PUT URL, uploads straight to the private bucket, and
// then sends only the object key with its chat message.

export interface PhotoStore {
  /** URL the browser PUTs the JPEG to. Valid for 5 minutes. */
  uploadUrl(key: string, size: number): Promise<string>;
  /** Short-lived URL for showing a saved photo. */
  viewUrl(key: string): Promise<string>;
  /** Read the image for the model. Rejects objects over the size limit. */
  read(key: string): Promise<Uint8Array>;
}

/** Every user's photos live under their own prefix; keys are never accepted from other prefixes. */
export const userPhotoPrefix = (userId: string) => `uploads/${userId}/`;
export const newPhotoKey = (userId: string) => `${userPhotoPrefix(userId)}${randomUUID()}.jpg`;
export const ownsPhoto = (userId: string, key: string) =>
  key.startsWith(userPhotoPrefix(userId)) && /^[\w/-]+\.jpg$/.test(key) && !key.includes('..');

export class PhotoTooLargeError extends Error {}

class S3PhotoStore implements PhotoStore {
  private s3 = new S3Client({});
  constructor(private bucket: string) {}

  async uploadUrl(key: string, size: number) {
    // Content-Type and Content-Length are part of the signature, so the upload
    // must be a JPEG of exactly the size the API approved.
    return getSignedUrl(
      this.s3,
      new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: 'image/jpeg', ContentLength: size }),
      { expiresIn: 300, signableHeaders: new Set(['content-type', 'content-length']) },
    );
  }

  async viewUrl(key: string) {
    return getSignedUrl(this.s3, new GetObjectCommand({ Bucket: this.bucket, Key: key }), { expiresIn: 3600 });
  }

  async read(key: string) {
    const res = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    if ((res.ContentLength ?? 0) > config.maxUploadBytes) throw new PhotoTooLargeError();
    return res.Body!.transformToByteArray();
  }
}

/** Keeps uploads in memory; the dev server serves the PUT/GET URLs itself. */
export class MemoryPhotoStore implements PhotoStore {
  files = new Map<string, Uint8Array>();
  constructor(private baseUrl = 'http://localhost:4000') {}

  async uploadUrl(key: string) {
    return `${this.baseUrl}/local-photos/${key}`;
  }
  async viewUrl(key: string) {
    return `${this.baseUrl}/local-photos/${key}`;
  }
  async read(key: string) {
    const file = this.files.get(key);
    if (!file) throw new Error(`No photo at ${key}`);
    if (file.byteLength > config.maxUploadBytes) throw new PhotoTooLargeError();
    return file;
  }
}

let instance: PhotoStore | undefined;

export function getPhotoStore(): PhotoStore {
  instance ??= config.photoStore === 'memory' ? new MemoryPhotoStore() : new S3PhotoStore(config.photoBucket);
  return instance;
}

export function setPhotoStore(store: PhotoStore) {
  instance = store;
}
