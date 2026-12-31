'use client';

// Sign-up page: registration form with debounced live username availability check, then redirects to /verify/[username].
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useDebounceValue } from 'usehooks-ts';
import axios, { AxiosError } from 'axios';
import { Loader2 } from 'lucide-react';
import { toast } from 'react-toastify';
import * as z from 'zod';
import { ApiResponse } from '@/types/ApiResponse';
import { signUpSchema } from '@/schemas/signUpSchema';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';

export default function SignUpForm() {
  const [username, setUsername] = useState('');
  const [usernameMessage, setUsernameMessage] = useState('');
  const [isUsernameAvailable, setIsUsernameAvailable] = useState<
    boolean | null
  >(null);
  const [isCheckingUsername, setIsCheckingUsername] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [debouncedUsername] = useDebounceValue(username, 300);
  const router = useRouter();

  const form = useForm<z.infer<typeof signUpSchema>>({
    resolver: zodResolver(signUpSchema),
    defaultValues: {
      username: '',
      email: '',
      password: '',
    },
  });

  useEffect(() => {
    if (!debouncedUsername || !/^[a-zA-Z0-9_]{2,20}$/.test(debouncedUsername)) {
      return;
    }

    const controller = new AbortController();

    const checkUsernameUnique = async () => {
      try {
        const response = await axios.get<ApiResponse>(
          `/api/check-username-unique?username=${encodeURIComponent(
            debouncedUsername
          )}`,
          { signal: controller.signal }
        );
        setUsernameMessage(response.data.message);
        setIsUsernameAvailable(response.data.success);
      } catch (error) {
        if (axios.isCancel(error)) {
          return;
        }
        const axiosError = error as AxiosError<ApiResponse>;
        setUsernameMessage(
          axiosError.response?.data.message ?? 'Error checking username'
        );
        setIsUsernameAvailable(false);
      } finally {
        if (!controller.signal.aborted) {
          setIsCheckingUsername(false);
        }
      }
    };

    checkUsernameUnique();

    return () => {
      controller.abort();
    };
  }, [debouncedUsername]);

  const onSubmit = async (data: z.infer<typeof signUpSchema>) => {
    setIsSubmitting(true);

    try {
      const response = await axios.post<ApiResponse>('/api/sign-up', data);
      toast.success(response.data.message);
      router.replace(`/verify/${encodeURIComponent(data.username.trim())}`);
    } catch (error) {
      const axiosError = error as AxiosError<ApiResponse>;
      toast.error(
        axiosError.response?.data.message ?? 'There was a problem with sign up'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex-grow flex justify-center items-center px-4 py-6">
      <div className="w-full max-w-md p-6 space-y-5 bg-card border border-border rounded-lg">
        <div className="text-center">
          <h1 className="text-3xl font-extrabold tracking-tight mb-2 text-primary">
            AnonBox
          </h1>
          <p className="text-sm text-muted-foreground">
            Sign up to start your AnonBox journey
          </p>
        </div>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            <FormField
              name="username"
              control={form.control}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Username</FormLabel>
                  <Input
                    placeholder="Choose a username (e.g., john_doe)"
                    {...field}
                    onChange={(e) => {
                      const val = e.target.value;
                      field.onChange(e);
                      setUsername(val);
                      if (!val) {
                        setUsernameMessage('');
                        setIsUsernameAvailable(null);
                        setIsCheckingUsername(false);
                      } else if (!/^[a-zA-Z0-9_]{2,20}$/.test(val)) {
                        setUsernameMessage(
                          'Username must be 2–20 characters (letters, numbers, underscores)'
                        );
                        setIsUsernameAvailable(false);
                        setIsCheckingUsername(false);
                      } else {
                        setUsernameMessage('');
                        setIsUsernameAvailable(null);
                        setIsCheckingUsername(true);
                      }
                    }}
                  />

                  {isCheckingUsername && (
                    <Loader2 className="h-4 w-4 animate-spin mt-1" />
                  )}

                  {!isCheckingUsername && usernameMessage && (
                    <p
                      className={`text-sm mt-1 ${
                        isUsernameAvailable
                          ? 'text-green-600'
                          : 'text-red-600'
                      }`}
                    >
                      {usernameMessage}
                    </p>
                  )}

                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              name="email"
              control={form.control}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Email</FormLabel>
                  <Input
                    type="email"
                    placeholder="you@example.com"
                    {...field}
                  />
                  <p className="text-xs text-muted-foreground">
                    We will send you a verification code
                  </p>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              name="password"
              control={form.control}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Password</FormLabel>
                  <Input
                    type="password"
                    placeholder="At least 6 characters"
                    {...field}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button
              type="submit"
              className="w-full"
              disabled={
                isSubmitting ||
                isCheckingUsername ||
                isUsernameAvailable === false
              }
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Please wait
                </>
              ) : (
                'Sign Up'
              )}
            </Button>
          </form>
        </Form>

        <div className="text-center mt-4 text-sm text-muted-foreground">
          <p>
            Already a member?{' '}
            <Link
              href="/sign-in"
              className="font-medium text-primary hover:underline underline-offset-4"
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
