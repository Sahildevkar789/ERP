import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import AuthLayout from '@/layouts/AuthLayout';
import { Input } from '@/components/common/Input';
import { Button } from '@/components/common/Button';
import { Alert } from '@/components/common/Alert';
import { forgotUserPassword } from '@/services/authService';
import { getApiErrorMessage } from '@/services/api';

const forgotSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
});

function ForgotPasswordPage() {
  const [serverError, setServerError] = useState('');
  const [result, setResult] = useState(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(forgotSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = async (values) => {
    setServerError('');
    setResult(null);
    try {
      const data = await forgotUserPassword(values);
      setResult(data);
    } catch (error) {
      setServerError(getApiErrorMessage(error, 'Request failed'));
    }
  };

  return (
    <AuthLayout
      title="Forgot Password"
      subtitle="Request a password reset token for your account"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {serverError && <Alert variant="error">{serverError}</Alert>}

        {result && (
          <Alert variant="success" title="Reset request processed">
            <p>
              If an active account exists for that email, a password reset link
              has been sent to your inbox.
            </p>
          </Alert>
        )}

        <Input
          label="Account Email"
          type="email"
          placeholder="admin@company.com"
          error={errors.email?.message}
          {...register('email')}
        />

        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Sending...' : 'Request Reset Link'}
        </Button>

        <div className="flex items-center justify-between text-sm pt-2">
          <Link to="/login" className="text-slate-600 hover:underline">
            Back to sign in
          </Link>
          <Link to="/reset-password" className="text-slate-900 font-medium hover:underline">
            Already have a token?
          </Link>
        </div>
      </form>
    </AuthLayout>
  );
}

export default ForgotPasswordPage;
