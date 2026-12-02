import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Building2, KeyRound } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  fetchCompanyProfile,
  updateCompanyProfile,
} from '@/services/companyService';
import { changeUserPassword } from '@/services/authService';
import { getApiErrorMessage } from '@/services/api';
import { PageHeader } from '@/components/common/PageHeader';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/common/Card';
import { Input } from '@/components/common/Input';
import { Button } from '@/components/common/Button';
import { LoadingState } from '@/components/common/LoadingState';
import { ErrorState } from '@/components/common/ErrorState';

const companyProfileSchema = z.object({
  name: z.string().trim().min(2, 'Company name is required'),
  businessType: z.string().min(1),
  email: z.string().trim().email('Valid email required'),
  phone: z.string().trim().min(7, 'Valid phone required'),
  gstin: z.string().trim().optional(),
  currency: z.string().trim().length(3, '3-letter currency code required'),
  timezone: z.string().trim().min(2, 'Timezone required'),
  logoUrl: z.string().trim().optional(),
  line1: z.string().trim().optional(),
  city: z.string().trim().optional(),
  state: z.string().trim().optional(),
  postalCode: z.string().trim().optional(),
  country: z.string().trim().optional(),
  allowNegativeInventory: z.boolean().optional(),
  invoicePrefix: z.string().trim().min(1).max(12).optional(),
  taxEnabled: z.boolean().optional(),
});

const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, 'Current password required'),
  newPassword: z.string().min(8, 'Min 8 characters'),
});

function CompanySettingsPage() {
  const { hasPermission, refreshUser, logout } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const canUpdateCompany = hasPermission('company', 'update');

  const companyQuery = useQuery({
    queryKey: ['company-profile'],
    queryFn: fetchCompanyProfile,
  });

  const profileForm = useForm({
    resolver: zodResolver(companyProfileSchema),
    defaultValues: {
      name: '',
      businessType: 'retail_shop',
      email: '',
      phone: '',
      gstin: '',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      logoUrl: '',
      line1: '',
      city: '',
      state: '',
      postalCode: '',
      country: 'India',
      allowNegativeInventory: false,
      invoicePrefix: 'INV',
      taxEnabled: true,
    },
  });

  useEffect(() => {
    const c = companyQuery.data?.company;
    if (c) {
      profileForm.reset({
        name: c.name || '',
        businessType: c.businessType || 'retail_shop',
        email: c.email || '',
        phone: c.phone || '',
        gstin: c.gstin || '',
        currency: c.currency || 'INR',
        timezone: c.timezone || 'Asia/Kolkata',
        logoUrl: c.logoUrl || '',
        line1: c.address?.line1 || '',
        city: c.address?.city || '',
        state: c.address?.state || '',
        postalCode: c.address?.postalCode || '',
        country: c.address?.country || 'India',
        allowNegativeInventory: Boolean(c.settings?.allowNegativeInventory),
        invoicePrefix: c.settings?.invoicePrefix || 'INV',
        taxEnabled: c.settings?.taxEnabled ?? true,
      });
    }
  }, [companyQuery.data, profileForm]);

  const passwordForm = useForm({
    resolver: zodResolver(passwordChangeSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
    },
  });

  const updateCompanyMutation = useMutation({
    mutationFn: (values) =>
      updateCompanyProfile({
        name: values.name,
        businessType: values.businessType,
        email: values.email,
        phone: values.phone,
        gstin: values.gstin || '',
        currency: values.currency,
        timezone: values.timezone,
        logoUrl: values.logoUrl || '',
        address: {
          line1: values.line1 || '',
          city: values.city || '',
          state: values.state || '',
          postalCode: values.postalCode || '',
          country: values.country || 'India',
        },
        settings: {
          allowNegativeInventory: Boolean(values.allowNegativeInventory),
          invoicePrefix: values.invoicePrefix || 'INV',
          taxEnabled: Boolean(values.taxEnabled),
        },
      }),
    onSuccess: async () => {
      toast.success('Company settings saved');
      await queryClient.invalidateQueries({ queryKey: ['company-profile'] });
      await refreshUser();
    },
    onError: (err) => {
      toast.error('Failed to save settings', getApiErrorMessage(err));
    },
  });

  const changePasswordMutation = useMutation({
    mutationFn: changeUserPassword,
    onSuccess: async () => {
      toast.success(
        'Password updated',
        'Please sign in again with your new password.'
      );
      passwordForm.reset();
      setTimeout(() => logout(), 1000);
    },
    onError: (err) => {
      toast.error('Password update failed', getApiErrorMessage(err));
    },
  });

  if (companyQuery.isLoading) {
    return <LoadingState label="Loading company settings..." rows={5} />;
  }

  if (companyQuery.isError) {
    return (
      <ErrorState
        message={getApiErrorMessage(companyQuery.error)}
        onRetry={companyQuery.refetch}
      />
    );
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <PageHeader
        title="Company Settings"
        description="Manage organization details, GSTIN, billing defaults, and security preferences"
      />

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-slate-700" />
            <div>
              <CardTitle>Organization Profile &amp; Preferences</CardTitle>
              <CardDescription>
                Changes apply across invoices, inventory policies, and reports
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={profileForm.handleSubmit((v) =>
              updateCompanyMutation.mutate(v)
            )}
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
          >
            <Input
              label="Company Name"
              disabled={!canUpdateCompany}
              error={profileForm.formState.errors.name?.message}
              {...profileForm.register('name')}
            />
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Business Type
              </label>
              <select
                disabled={!canUpdateCompany}
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
                {...profileForm.register('businessType')}
              >
                <option value="retail_shop">Retail Shop</option>
                <option value="supermarket">Supermarket</option>
                <option value="wholesaler">Wholesaler</option>
                <option value="distributor">Distributor</option>
                <option value="ecommerce">E-commerce</option>
                <option value="multi_branch">Multi-branch</option>
                <option value="other">Other</option>
              </select>
            </div>
            <Input
              label="Company Email"
              type="email"
              disabled={!canUpdateCompany}
              error={profileForm.formState.errors.email?.message}
              {...profileForm.register('email')}
            />
            <Input
              label="Phone"
              disabled={!canUpdateCompany}
              error={profileForm.formState.errors.phone?.message}
              {...profileForm.register('phone')}
            />
            <Input
              label="GSTIN"
              disabled={!canUpdateCompany}
              error={profileForm.formState.errors.gstin?.message}
              {...profileForm.register('gstin')}
            />
            <Input
              label="Currency"
              disabled={!canUpdateCompany}
              error={profileForm.formState.errors.currency?.message}
              {...profileForm.register('currency')}
            />
            <Input
              label="Timezone"
              disabled={!canUpdateCompany}
              error={profileForm.formState.errors.timezone?.message}
              {...profileForm.register('timezone')}
            />
            <Input
              label="Invoice Prefix"
              disabled={!canUpdateCompany}
              {...profileForm.register('invoicePrefix')}
            />
            <Input
              label="Address Line 1"
              disabled={!canUpdateCompany}
              {...profileForm.register('line1')}
            />
            <Input
              label="City"
              disabled={!canUpdateCompany}
              {...profileForm.register('city')}
            />
            <Input
              label="State"
              disabled={!canUpdateCompany}
              {...profileForm.register('state')}
            />
            <Input
              label="Postal Code"
              disabled={!canUpdateCompany}
              {...profileForm.register('postalCode')}
            />

            <div className="md:col-span-2 lg:col-span-3 flex flex-wrap gap-6 pt-2">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  disabled={!canUpdateCompany}
                  className="h-4 w-4 rounded border-slate-300"
                  {...profileForm.register('taxEnabled')}
                />
                Enable tax calculation on sales &amp; invoices
              </label>

              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  disabled={!canUpdateCompany}
                  className="h-4 w-4 rounded border-slate-300"
                  {...profileForm.register('allowNegativeInventory')}
                />
                Allow negative inventory override
              </label>
            </div>

            {canUpdateCompany && (
              <div className="md:col-span-2 lg:col-span-3 flex justify-end pt-2">
                <Button
                  type="submit"
                  disabled={updateCompanyMutation.isPending}
                >
                  {updateCompanyMutation.isPending
                    ? 'Saving...'
                    : 'Save Settings'}
                </Button>
              </div>
            )}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-slate-700" />
            <div>
              <CardTitle>Account Security</CardTitle>
              <CardDescription>
                Update your personal login password
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={passwordForm.handleSubmit((v) =>
              changePasswordMutation.mutate(v)
            )}
            className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end"
          >
            <Input
              label="Current Password"
              type="password"
              error={passwordForm.formState.errors.currentPassword?.message}
              {...passwordForm.register('currentPassword')}
            />
            <Input
              label="New Password"
              type="password"
              error={passwordForm.formState.errors.newPassword?.message}
              {...passwordForm.register('newPassword')}
            />
            <Button type="submit" disabled={changePasswordMutation.isPending}>
              {changePasswordMutation.isPending
                ? 'Updating...'
                : 'Change Password'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export default CompanySettingsPage;
