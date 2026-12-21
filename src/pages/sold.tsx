import * as React from 'react'
import { Search, Tag, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'

import { EmptyState } from '@/components/common/empty-state'
import { ErrorState } from '@/components/common/error-state'
import { DeleteVehicleDialog } from '@/components/vehicles/delete-vehicle-dialog'
import { HistoryDialog } from '@/components/vehicles/history-dialog'
import { VehicleCard } from '@/components/vehicles/vehicle-card'
import { VehicleFormDialog } from '@/components/vehicles/vehicle-form-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { usePhotoUrls } from '@/hooks/use-photo-urls'
import { useVehicles } from '@/hooks/use-vehicles'
import { buildBrandRecord } from '@/lib/brand-record'
import { formatNaira, formatNairaCompact, toDateInputValue } from '@/lib/format'
import { SOLD_PERIODS, soldInPeriod } from '@/lib/sold-period'
import type { SoldPeriod } from '@/lib/sold-period'
import { cn } from '@/lib/utils'
import { searchHaystack } from '@/lib/vehicle-search'
import type { VehicleWithOwner } from '@/types/database'

const NO_VEHICLES: VehicleWithOwner[] = []

/** Every vehicle that has been sold, newest sale first, with what it came to. */
export default function SoldPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { data: vehicles = NO_VEHICLES, isLoading, isError, error, refetch } = useVehicles()

  const [today] = React.useState(() => toDateInputValue(new Date()))
  const [query, setQuery] = React.useState('')
  const [editing, setEditing] = React.useState<VehicleWithOwner | null>(null)
  const [history, setHistory] = React.useState<VehicleWithOwner | null>(null)
  const [pendingDelete, setPendingDelete] = React.useState<VehicleWithOwner | null>(null)

  // In the URL, so opening a car and coming back keeps the period.
  const period: SoldPeriod =
    SOLD_PERIODS.find((p) => p.value === searchParams.get('period'))?.value ?? 'all'
  const setPeriod = (next: SoldPeriod) =>
    setSearchParams(next === 'all' ? {} : { period: next }, { replace: true })

  const soldCount = React.useMemo(
    () => vehicles.filter((v) => v.status === 'sold').length,
    [vehicles],
  )

  // The figures describe exactly the cars listed below them.
  const record = React.useMemo(() => {
    const needle = query.trim().toLowerCase()
    return buildBrandRecord(
      vehicles.filter(
        (v) =>
          v.status === 'sold' &&
          soldInPeriod(v.sold_date, period, today) &&
          (!needle || searchHaystack(v).includes(needle)),
      ),
    )
  }, [vehicles, period, today, query])
  const { sales } = record

  const firstPhotos = React.useMemo(
    () => sales.flatMap((v) => (v.photos[0] ? [v.photos[0]] : [])),
    [sales],
  )
  const { data: photoUrls = {} } = usePhotoUrls(firstPhotos)

  const figures = [
    { label: 'Vehicles sold', value: String(record.sold) },
    {
      label: 'Sales total',
      value: formatNairaCompact(record.salesTotal, '₦0'),
      title: formatNaira(record.salesTotal, '₦0'),
    },
    {
      label: 'Average sale',
      value: formatNairaCompact(record.averageSale),
      title: formatNaira(record.averageSale),
    },
    {
      label: 'Average time to sell',
      value:
        record.averageDaysToSell === null
          ? '—'
          : `${record.averageDaysToSell} day${record.averageDaysToSell === 1 ? '' : 's'}`,
    },
  ]

  return (
    <div className="page-enter space-y-6">
      <header className="glass-hero rounded-[2rem] p-6 sm:p-8">
        <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Inventory</p>
        <h1 className="mt-2 text-4xl tracking-tight text-display sm:text-5xl">Sold</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {isLoading
            ? 'Loading records…'
            : isError
              ? 'Records could not be loaded'
              : `${sales.length} of ${soldCount} sold vehicle${soldCount === 1 ? '' : 's'}, newest sale first`}
        </p>

        {!isLoading && !isError ? (
          <dl className="mt-6 grid grid-cols-2 gap-2 lg:grid-cols-4">
            {figures.map(({ label, value, title }) => (
              <div
                key={label}
                className="flex flex-col-reverse justify-end rounded-2xl border border-white/40 bg-white/30 px-4 py-3"
              >
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd
                  title={title}
                  className="text-2xl font-light tabular-nums tracking-tight sm:text-3xl"
                >
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}

        <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search make, model, VIN, plate, buyer, owner…"
              className="pl-11 pr-11"
              aria-label="Search sold vehicles"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-white/50 hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            ) : null}
          </div>

          <div
            role="group"
            aria-label="When it was sold"
            className="flex items-center gap-1 rounded-full border border-white/35 bg-white/25 p-1"
          >
            {SOLD_PERIODS.map(({ label, value }) => (
              <button
                key={value}
                type="button"
                onClick={() => setPeriod(value)}
                aria-pressed={period === value}
                className={cn(
                  'flex-1 whitespace-nowrap rounded-full px-1.5 py-2 text-xs font-medium transition-colors sm:px-3.5 sm:text-sm',
                  period === value
                    ? 'pill-nav-active text-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {isError ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[22rem] rounded-[1.75rem]" />
          ))}
        </div>
      ) : sales.length === 0 ? (
        <EmptyState
          icon={Tag}
          title={soldCount === 0 ? 'Nothing sold yet' : 'No sales match that'}
          description={
            soldCount === 0
              ? 'Press Sold on a vehicle card and it will appear here.'
              : 'Try a different search, or a longer period.'
          }
          action={
            soldCount === 0 ? (
              <Button variant="outline" asChild>
                <Link to="/vehicles">Go to vehicles</Link>
              </Button>
            ) : (
              <Button
                variant="outline"
                onClick={() => {
                  setQuery('')
                  setPeriod('all')
                }}
              >
                Show every sale
              </Button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {sales.map((vehicle) => (
            <VehicleCard
              key={vehicle.id}
              vehicle={vehicle}
              photoUrl={vehicle.photos[0] ? photoUrls[vehicle.photos[0].path] : undefined}
              onHistory={setHistory}
              onEdit={setEditing}
              onDelete={setPendingDelete}
            />
          ))}
        </div>
      )}

      <VehicleFormDialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null)
        }}
        vehicle={editing}
      />

      <HistoryDialog
        open={history !== null}
        onOpenChange={(open) => {
          if (!open) setHistory(null)
        }}
        vehicle={history}
      />

      <DeleteVehicleDialog vehicle={pendingDelete} onClose={() => setPendingDelete(null)} />
    </div>
  )
}
