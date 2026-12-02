import { useState } from 'react';
import { PageHeader } from '@/components/common/PageHeader';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/common/Card';
import { SearchInput } from '@/components/common/SearchInput';
import { FilterSelect } from '@/components/common/FilterSelect';
import { DataTable } from '@/components/tables/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { Badge } from '@/components/common/Badge';

const DEFAULT_STATUS_OPTIONS = [
  { value: 'all', label: 'All records' },
  { value: 'active', label: 'Active' },
];

export function ModuleWorkspacePage({
  title,
  description,
  columns = [],
  emptyTitle,
  emptyDescription,
}) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title={title}
        description={description}
        actions={<Badge variant="info">Module Ready</Badge>}
      />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput
              value={search}
              onChange={(val) => {
                setSearch(val);
                setPage(1);
              }}
              placeholder={`Search ${title.toLowerCase()}...`}
              className="w-56"
            />
            <FilterSelect
              value={status}
              onChange={(val) => {
                setStatus(val);
                setPage(1);
              }}
              options={DEFAULT_STATUS_OPTIONS}
            />
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <DataTable
            columns={columns}
            data={[]}
            emptyTitle={emptyTitle || `No ${title.toLowerCase()} records yet`}
            emptyDescription={
              emptyDescription ||
              `Your ${title.toLowerCase()} ledger is currently empty. Records will populate as soon as operations begin.`
            }
          />
          <Pagination
            page={page}
            totalPages={1}
            total={0}
            onPageChange={setPage}
          />
        </CardContent>
      </Card>
    </div>
  );
}
