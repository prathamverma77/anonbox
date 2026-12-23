import Link from 'next/link';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <main className="flex-grow flex flex-col items-center justify-center px-4 py-16 text-center bg-gray-50">
      <h1 className="text-5xl font-bold mb-3">404</h1>
      <p className="text-lg text-muted-foreground mb-6">
        The page you are looking for does not exist.
      </p>
      <Link href="/">
        <Button>Back to Home</Button>
      </Link>
    </main>
  );
}
