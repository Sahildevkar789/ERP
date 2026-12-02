import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import AuthLayout from '@/layouts/AuthLayout';
import { Input } from '@/components/common/Input';
import { Button } from '@/components/common/Button';
import { Alert } from '@/components/common/Alert';
import { useAuth } from '@/hooks/useAuth';
import { getApiErrorMessage } from '@/services/api';

const registerSchema = z
  .object({
    companyName: z.string().trim().min(2, 'Company name is required'),
    businessType: z.enum([
      'retail_shop',
      'supermarket',
      'wholesaler',
      'distributor',
      'ecommerce',
      'multi_branch',
      'other',
    ]),
    companyEmail: z.string().trim().email('Valid company email is required'),
    companyPhone: z.string().trim().min(7, 'Valid company phone is required'),
    gstin: z.string().trim().optional(),
    currency: z.string().trim().length(3, 'Use 3-letter code (e.g. INR)'),
    timezone: z.string().trim().min(2, 'Timezone is required'),
    adminName: z.string().trim().min(2, 'Your full name is required'),
    email: z.string().trim().email('Valid admin email is required'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(72),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

const BUSINESS_TYPES = [
  { value: 'retail_shop', label: 'Small Retail Shop' },
  { value: 'supermarket', label: 'Supermarket' },
  { value: 'wholesaler', label: 'Wholesaler' },
  { value: 'distributor', label: 'Distributor' },
  { value: 'ecommerce', label: 'E-commerce Seller' },
  { value: 'multi_branch', label: 'Multi-branch Retail' },
  { value: 'other', label: 'Other' },
];

function RegisterPage() {
  const { register: registerAccount } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      companyName: '',
      businessType: 'retail_shop',
      companyEmail: '',
      companyPhone: '',
      gstin: '',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      adminName: '',
      email: '',
      password: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (values) => {
    setServerError('');
    try {
      const { confirmPassword: _ignored, ...payload } = values;
      await registerAccount(payload);
      navigate('/company-settings', { replace: true });
    } catch (error) {
      setServerError(getApiErrorMessage(error, 'Registration failed'));
    }
  };

  return (
    <AuthLayout
      title="Create your RetailFlow workspace"
      subtitle="Register your company and Company Admin account"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        {serverError && <Alert variant="error">{serverError}</Alert>}

        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500 mb-3">
            Company Details
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Company Name"
              placeholder="Acme Retail Pvt Ltd"
              error={errors.companyName?.message}
              {...register('companyName')}
            />

            <div className="space-y-1.5">
              <label
                htmlFor="businessType"
                className="block text-sm font-medium text-slate-700"
              >
                Business Type
              </label>
              <select
                id="businessType"
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                {...register('businessType')}
              >
                {BUSINESS_TYPES.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </select>
            </div>

            <Input
              label="Company Email"
              type="email"
              placeholder="contact@acmeretail.com"
              error={errors.companyEmail?.message}
              {...register('companyEmail')}
            />

            <Input
              label="Company Phone"
              placeholder="+91 9876543210"
              error={errors.companyPhone?.message}
              {...register('companyPhone')}
            />

            <Input
              label="GSTIN (Optional)"
              placeholder="27ABCDE1234F1Z5"
              error={errors.gstin?.message}
              {...register('gstin')}
            />

            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Currency"
                placeholder="INR"
                error={errors.currency?.message}
                {...register('currency')}
              />
              <Input
                label="Timezone"
                placeholder="Asia/Kolkata"
                error={errors.timezone?.message}
                {...register('timezone')}
              />
            </div>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-4">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500 mb-3">
            Company Admin Account
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Full Name"
              placeholder="Priya Sharma"
              error={errors.adminName?.message}
              {...register('adminName')}
            />
            <Input
              label="Admin Email"
              type="email"
              placeholder="priya@acmeretail.com"
              error={errors.email?.message}
              {...register('email')}
            />
            <Input
              label="Password"
              type="password"
              placeholder="Min 8 characters"
              error={errors.password?.message}
              {...register('password')}
            />
            <Input
              label="Confirm Password"
              type="password"
              placeholder="Re-enter password"
              error={errors.confirmPassword?.message}
              {...register('confirmPassword')}
            />
          </div>
        </div>

        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Creating workspace...' : 'Register Company'}
        </Button>

        <p className="text-center text-sm text-slate-600">
          Already have an account?{' '}
          <Link
            to="/login"
            className="font-semibold text-slate-900 hover:underline"
          >
            Sign in
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}

export default RegisterPage;
