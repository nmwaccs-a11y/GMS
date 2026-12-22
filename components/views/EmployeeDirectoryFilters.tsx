'use client';

import { Search } from '@/components/ui/icons';
import { RegisterSearch } from '@/components/ui/Primitives';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { useErp } from '@/lib/erp-store';
import { departmentList } from '@/lib/work-lists';
import type { Employee } from '@/lib/erp-types';

export function matchesEmployee(employee: Employee, query: string, department: string) {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/);
  const searchable = [employee.name, employee.designation, employee.department].join(' ').toLocaleLowerCase();
  return (!department || employee.department === department) && terms.every(term => searchable.includes(term));
}

export function EmployeeDirectoryFilters({ query, department, setQuery, setDepartment, children }: {
  query: string;
  department: string;
  setQuery: (query: string) => void;
  setDepartment: (department: string) => void;
  children?: React.ReactNode;
}) {
  const { data } = useErp();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <RegisterSearch label="Search employees" placeholder="Search by name or job title" value={query} onChange={setQuery} className="min-w-48 flex-1 sm:w-auto" />
      <SearchableDropdown aria-label="Filter by department" className="w-full sm:w-52" value={department} onChange={setDepartment}
        options={[{ value: '', label: 'All departments' }, ...departmentList(data).map(entry => ({ value: entry.name, label: entry.name }))]} />
      {children}
    </div>
  );
}
