import { Alert, AlertDescription } from '@repo/ui/components/alert';
import { Button } from '@repo/ui/components/button';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldSeparator,
} from '@repo/ui/components/field';
import { formOptions } from '@tanstack/react-form';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useRouter, useSearch } from '@tanstack/react-router';
import { AlertCircleIcon } from 'lucide-react';
import { useState } from 'react';
import { getAuthQueryOptions } from '@/lib/auth/auth-query-options';
import { authClient } from '@/lib/auth/auth-client';
import { useAppForm } from '@/hooks/use-form';
import { Schema } from 'effect';

const SignupFormSchema = Schema.Struct({
  email: Schema.String.check(
    Schema.isPattern(
      /^(?!\.)(?!.*\.\.)([a-z0-9_'+\-.]*)[a-z0-9_+-]@([a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/i,
      { message: 'Invalid email address' },
    ),
  ),
  password: Schema.String.check(
    Schema.isMinLength(10, {
      message: 'Password must be at least 10 characters long',
    }),
    Schema.isMaxLength(30, {
      message: 'Password must be at most 30 characters long',
    }),
    Schema.isPattern(/[A-Z]/, {
      message: 'Password must contain at least one uppercase letter',
    }),
    Schema.isPattern(/[a-z]/, {
      message: 'Password must contain at least one lowercase letter',
    }),
    Schema.isPattern(/\d/, {
      message: 'Password must contain at least one number',
    }),
    Schema.isPattern(/[^A-Za-z0-9]/, {
      message: 'Password must contain at least one special character',
    }),
  ),
  confirmPassword: Schema.String,
}).check(
  Schema.makeFilter(({ password, confirmPassword }) =>
    password === confirmPassword
      ? undefined
      : {
          path: ['confirmPassword'],
          issue: 'Passwords do not match',
        },
  ),
);

type SignupFormSchema = typeof SignupFormSchema.Type;

const schema = Schema.toStandardSchemaV1(SignupFormSchema);

const signupFormOptions = formOptions({
  defaultValues: {
    email: '',
    password: '',
    confirmPassword: '',
  } satisfies SignupFormSchema,
  validators: {
    onChange: schema,
    onSubmit: schema,
  },
});

export function SignupForm() {
  const [error, setError] = useState<string | null>(null);
  const { redirectUrl } = useSearch({ from: '/_auth/signup' });
  const queryClient = useQueryClient();
  const router = useRouter();
  const form = useAppForm({
    ...signupFormOptions,
    onSubmit: async ({ value }) => {
      await authClient.signUp.email(
        {
          name: value.email,
          email: value.email,
          password: value.password,
          callbackURL: redirectUrl,
        },
        {
          onSuccess: async () => {
            // invalidate the auth query
            queryClient.removeQueries({
              queryKey: getAuthQueryOptions().queryKey,
            });
            // invalidate the router
            // await router.invalidate();
            // navigate to the redirect url
            await router.navigate({ to: redirectUrl, replace: true });
          },
          onError: ({ error }) => {
            setError(error.message ?? 'Unkown error occured please try again.');
          },
        },
      );
      // if (res.error) {
      //   setError(res.error.message ?? 'Unkown error occured please try again.');
      // } else if (res.data.user) {
      //   router.navigate({ to: redirectUrl, replace: true });
      // }
    },
  });
  return (
    <form
      className="flex flex-col gap-6"
      id="product-form"
      onSubmit={(e) => {
        e.preventDefault();
        form.handleSubmit();
      }}
    >
      <FieldGroup>
        <div className="flex flex-col items-center gap-1 text-center">
          <h1 className="text-2xl font-bold">Sign up</h1>
          <p className="text-muted-foreground text-sm text-balance">
            Enter your email below to sign up
          </p>
          {error && (
            <Alert variant="destructive" className="max-w-md">
              <AlertCircleIcon />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </div>
        <form.AppField name="email">
          {(field) => (
            <field.Input
              label="Email"
              placeholder="Example@example.com"
              type="email"
              field={field}
              required
              autofocus
            />
          )}
        </form.AppField>
        <form.AppField name="password">
          {(field) => (
            <field.Password
              label="Password"
              placeholder="Password"
              field={field}
            />
          )}
        </form.AppField>
        <form.AppField name="confirmPassword">
          {(field) => (
            <field.Password
              label="Confirm Password"
              placeholder="Confirm Password"
              field={field}
            />
          )}
        </form.AppField>
        <form.AppForm>
          <form.SubmitButton label="Sign up" />
        </form.AppForm>
        <FieldSeparator>Or continue with</FieldSeparator>
        <Field>
          <Button variant="outline" type="button">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
              <path
                d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z"
                fill="currentColor"
              />
            </svg>
            Sign up with Google
          </Button>
          <FieldDescription className="text-center">
            Already have an account?{' '}
            <Link
              to="/login"
              search={{ redirectUrl: '/' }}
              className="underline underline-offset-4"
            >
              Login
            </Link>
          </FieldDescription>
        </Field>
      </FieldGroup>
    </form>
  );
}
