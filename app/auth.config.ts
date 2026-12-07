import { NextAuthConfig } from 'next-auth';

/** Pages that require a signed-in user. */
const protectedPrefixes = ['/profile', '/settings'];

export const authConfig = {
  pages: {
    signIn: '/login',
  },
  providers: [
    // added later in auth.ts since it requires bcrypt which is only compatible with Node.js
    // while this file is also used in non-Node.js environments
  ],
  callbacks: {
    authorized({ auth, request: { nextUrl } }) {
      let isLoggedIn = !!auth?.user;
      let { pathname } = nextUrl;

      if (protectedPrefixes.some((p) => pathname.startsWith(p))) {
        return isLoggedIn; // false redirects to /login?callbackUrl=...
      }
      if (isLoggedIn && (pathname === '/login' || pathname === '/register')) {
        return Response.redirect(new URL('/', nextUrl));
      }

      return true;
    },
  },
} satisfies NextAuthConfig;
