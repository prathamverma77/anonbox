'use client';

import React from 'react';
import Link from 'next/link';
import { useSession, signOut } from 'next-auth/react';
import { Button } from './ui/button';

function Navbar() {
  const { data: session } = useSession();
  const user = session?.user;

  return (
    <nav className="p-4 md:p-6 shadow-md bg-gray-900 text-white">
      <div className="container mx-auto flex flex-col md:flex-row justify-between items-center gap-4">
        <Link href="/" className="text-xl font-bold">
          AnonBox
        </Link>

        {user ? (
          <div className="flex flex-col md:flex-row items-center gap-3">
            <span className="text-sm text-gray-200">
              Welcome, {user.username || user.email}
            </span>
            <Link href="/dashboard">
              <Button variant="secondary" className="w-full md:w-auto">
                Dashboard
              </Button>
            </Link>
            <Button
              onClick={() => signOut({ callbackUrl: '/' })}
              className="w-full md:w-auto bg-slate-100 text-black"
              variant="outline"
            >
              Logout
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Link href="/sign-up">
              <Button variant="secondary">Sign Up</Button>
            </Link>
            <Link href="/sign-in">
              <Button className="bg-slate-100 text-black" variant="outline">
                Login
              </Button>
            </Link>
          </div>
        )}
      </div>
    </nav>
  );
}

export default Navbar;
