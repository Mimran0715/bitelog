import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { compare } from 'bcrypt-ts';
import { getUser } from 'app/db';
import { authConfig } from 'app/auth.config';

export const {
  handlers: { GET, POST },
  auth,
  signIn,
  signOut,
  update,
} = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      async authorize({ email, password }: any) {
        let user = await getUser(email);
        if (user.length === 0) return null;
        let passwordsMatch = await compare(password, user[0].password!);
        if (!passwordsMatch) return null;
        // Only expose non-sensitive fields to the session token.
        return { id: String(user[0].id), email: user[0].email, name: user[0].name };
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    // Lets `update({ user: { name } })` refresh the name in the session cookie.
    jwt({ token, trigger, session }) {
      if (trigger === 'update' && session?.user?.name !== undefined) {
        token.name = session.user.name;
      }
      return token;
    },
  },
});
