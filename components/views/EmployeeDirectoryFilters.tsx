'use client';

import { Search } from '@/components/ui/icons';
import { inputClass } from '@/components/ui/Primitives';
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
      <label className="relative min-w-48 flex-1">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--erp-chart-caption)]" />
        <input type="search" aria-label="Search employees" placeholder="Search by name or job title"
          className={inputClass + ' pl-9'} value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      <SearchableDropdown aria-label="Filter by department" className="w-full sm:w-52" value={department} onChange={setDepartment}
        options={[{ value: '', label: 'All departments' }, ...departmentList(data).map(entry => ({ value: entry.name, label: entry.name }))]} />
      {children}
    </div>
  );
}
