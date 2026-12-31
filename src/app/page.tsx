'use client';

// Landing page: compact hero with session-aware CTAs and an autoplaying demo message carousel.
import { useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { Mail } from 'lucide-react';
import Autoplay from 'embla-carousel-autoplay';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Carousel,
  CarouselContent,
  CarouselItem,
} from '@/components/ui/carousel';
import messages from '@/messages.json';

export default function Home() {
  const { data: session } = useSession();
  const [autoplayPlugin] = useState(() => Autoplay({ delay: 2500 }));

  return (
    <main className="flex-grow flex flex-col items-center justify-center gap-6 px-4 md:px-12 py-6">
      <section className="text-center max-w-2xl">
        <span className="inline-block mb-3 rounded border border-primary/40 bg-accent px-3 py-1 text-xs font-medium tracking-wide text-primary uppercase">
          Anonymous Feedback Platform
        </span>
        <h1 className="text-3xl md:text-5xl font-extrabold tracking-tight leading-tight">
          Dive into the World of{' '}
          <span className="text-primary">Anonymous Feedback</span>
        </h1>
        <p className="mt-3 text-sm md:text-base text-muted-foreground">
          AnonBox — Where your identity remains a secret and honest messages stand out.
        </p>

        <div className="mt-5 flex flex-wrap justify-center gap-3">
          {session?.user ? (
            <Link href="/dashboard">
              <Button>Go to Dashboard</Button>
            </Link>
          ) : (
            <>
              <Link href="/sign-up">
                <Button>Get Started</Button>
              </Link>
              <Link href="/sign-in">
                <Button variant="outline">Sign In</Button>
              </Link>
            </>
          )}
        </div>
      </section>

      <Carousel
        plugins={[autoplayPlugin]}
        className="w-full max-w-md md:max-w-lg"
      >
        <CarouselContent>
          {messages.map((message, index) => (
            <CarouselItem key={index} className="p-2">
              <Card className="border-border bg-card py-4 gap-3">
                <CardHeader className="px-5">
                  <CardTitle className="text-primary text-base">
                    {message.title}
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-5 flex items-start gap-3">
                  <div className="rounded border border-primary/30 bg-accent p-2 text-primary shrink-0">
                    <Mail className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm text-foreground">{message.content}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {message.received}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </CarouselItem>
          ))}
        </CarouselContent>
      </Carousel>
    </main>
  );
}
