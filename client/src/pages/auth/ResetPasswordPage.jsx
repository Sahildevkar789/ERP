import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import AuthLayout from '@/layouts/AuthLayout';
import { Input } from '@/components/common/Input';
import { Button } from '@/components/common/Button';
import { Alert } from '@/components/common/Alert';
import { resetUserPassword } from '@/services/authService';
import { getApiErrorMessage } from '@/services/api';

const resetSchema = z
  .object({
    token: z.string().trim().min(10, 'Reset token is required'),
    newPassword: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(72),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(resetSchema),
    defaultValues: {
      token: searchParams.get('token') || '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (values) => {
    setServerError('');
    setSuccessMsg('');
    try {
      await resetUserPassword({
        token: values.token,
        newPassword: values.newPassword,
      });
      setSuccessMsg('Password reset successfully. Redirecting to login...');
      setTimeout(() => navigate('/login', { replace: true }), 1200);
    } catch (error) {
      setServerError(getApiErrorMessage(error, 'Failed to reset password'));
    }
  };

  return (
    <AuthLayout
      title="Reset Password"
      subtitle="Choose a new password for your account"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {serverError && <Alert variant="error">{serverError}</Alert>}
        {successMsg && <Alert variant="success">{successMsg}</Alert>}

        <Input
          label="Reset Token"
          placeholder="Paste your reset token"
          error={errors.token?.message}
          {...register('token')}
        />

        <Input
          label="New Password"
          type="password"
          placeholder="Min 8 characters"
          error={errors.newPassword?.message}
          {...register('newPassword')}
        />

        <Input
          label="Confirm New Password"
          type="password"
          placeholder="Re-enter new password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />

        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Resetting...' : 'Reset Password'}
        </Button>

        <p className="text-center text-sm text-slate-600 pt-2">
          <Link to="/login" className="font-medium text-slate-900 hover:underline">
            Return to Sign In
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}

export default ResetPasswordPage;
