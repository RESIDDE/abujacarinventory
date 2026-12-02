import * as React from 'react'
import { Crown, KeyRound, Loader2, Lock, Plus, Settings, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'

import { BrandLogo } from '@/components/brands/brand-logo'
import { BrandStrip } from '@/components/brands/brand-strip'
import { CeoVehicleCard } from '@/components/ceo/ceo-vehicle-card'
import { EmptyState } from '@/components/common/empty-state'
import { ErrorState } from '@/components/common/error-state'
import { MovementDialog } from '@/components/vehicles/movement-dialog'
import { VehicleFormDialog } from '@/components/vehicles/vehicle-form-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useCeoStatus, useCeoVehicles, useLockCeo, useUnlockCeo } from '@/hooks/use-ceo'
import type { CeoStatus } from '@/hooks/use-ceo'
import { usePhotoUrls } from '@/hooks/use-photo-urls'
import { brandFromSlug, groupByBrand, vehicleBrand } from '@/lib/brands'
import { describeDbError } from '@/lib/errors'
import { formatNairaCompact, toDateInputValue } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { VehicleEventType, VehicleWithOwner } from '@/types/database'

const NO_VEHICLES: VehicleWithOwner[] = []

export default function CeoPage() {
  const status = useCeoStatus()

  if (status.isError) {
    return (
      <div className="page-enter">
        <ErrorState error={status.error} onRetry={status.refetch} />
      </div>
    )
  }

  if (status.isLoading || !status.data) {
    return (
      <div className="page-enter space-y-4">
        <Skeleton className="h-40 rounded-[2rem]" />
        <Skeleton className="h-64 rounded-[1.75rem]" />
      </div>
    )
  }

  if (!status.data.configured) return <NotSetUp isAdmin={status.data.isAdmin} />
  if (!status.data.unlocked) return <Unlock />
  return <CeoInventory status={status.data} />
}

function NotSetUp({ isAdmin }: { isAdmin: boolean }) {
  return (
    <div className="page-enter mx-auto max-w-lg pt-6">
      <EmptyState
        icon={Lock}
        title="The CEO page has no password yet"
        description={
          isAdmin
            ? 'Set one in Settings, then come back here to open it.'
            : 'An admin has to set the CEO password in Settings before this page can be opened.'
        }
        action={
          isAdmin ? (
            <Button asChild>
              <Link to="/settings">
                <Settings /> Go to Settings
              </Link>
            </Button>
          ) : undefined
        }
      />
    </div>
  )
}

function Unlock() {
  const unlock = useUnlockCeo()
  const [password, setPassword] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!password) return
    setError(null)
    try {
      await unlock.mutateAsync(password)
      setPassword('')
    } catch (err) {
      setError(describeDbError(err))
    }
  }

  return (
    <div className="page-enter mx-auto max-w-md pt-6">
      <form onSubmit={submit} className="glass-hero space-y-5 rounded-[2rem] p-6 sm:p-8">
        <span className="grid size-14 place-items-center rounded-full border border-white/50 bg-white/55">
          <Crown className="size-6" />
        </span>
        <div>
          <h1 className="text-3xl tracking-tight text-display">CEO page</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Enter the CEO password to open it on this device.
          </p>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="ceo-password" className="text-sm font-medium">
            Password
          </label>
          <Input
            id="ceo-password"
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'ceo-password-error' : undefined}
          />
          {error ? (
            <p id="ceo-password-error" role="alert" className="text-xs text-destructive">
              {error}
            </p>
          ) : null}
        </div>
        <Button type="submit" className="w-full" disabled={!password || unlock.isPending}>
          {unlock.isPending ? <Loader2 className="animate-spin" /> : <KeyRound />}
          Unlock
        </Button>
      </form>
    </div>
  )
}

function CeoInventory({ status }: { status: CeoStatus }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const { data: vehicles = NO_VEHICLES, isLoading, isError, error, refetch } = useCeoVehicles(true)
  const lock = useLockCeo()
  const [today] = React.useState(() => toDateInputValue(new Date()))

  const [formOpen, setFormOpen] = React.useState(false)
  const [editing, setEditing] = React.useState<VehicleWithOwner | null>(null)
  const [movement, setMovement] = React.useState<{
    vehicle: VehicleWithOwner
    eventType: VehicleEventType
  } | null>(null)

  const groups = React.useMemo(() => groupByBrand(vehicles), [vehicles])
  const brandSlug = searchParams.get('brand')
  const activeBrand = brandSlug
    ? (groups.find((g) => g.brand.slug === brandSlug)?.brand ?? brandFromSlug(brandSlug))
    : null
  const shown = React.useMemo(
    () => (brandSlug ? vehicles.filter((v) => vehicleBrand(v.make).slug === brandSlug) : vehicles),
    [vehicles, brandSlug],
  )

  const allPhotos = React.useMemo(() => shown.flatMap((v) => v.photos), [shown])
  const { data: photoUrls = {} } = usePhotoUrls(allPhotos)

  const figures = [
    { label: 'In stock', value: String(vehicles.filter((v) => v.status === 'in_stock').length) },
    { label: 'Sold', value: String(vehicles.filter((v) => v.status === 'sold').length) },
    {
      label: 'Duty not paid',
      value: String(vehicles.filter((v) => v.customs_duty_paid === false).length),
    },
    {
      label: 'Stock value',
      value: formatNairaCompact(
        vehicles.filter((v) => v.status === 'in_stock').reduce((sum, v) => sum + (v.price ?? 0), 0),
        '₦0',
      ),
    },
  ]

  const clearBrand = () => {
    const params = new URLSearchParams(searchParams)
    params.delete('brand')
    setSearchParams(params, { replace: true })
  }

  const lockNow = async () => {
    try {
      await lock.mutateAsync()
      toast.success('CEO page locked')
    } catch {
      toast.success('CEO page locked on this device')
    }
  }

  const until = status.expiresAt
    ? new Date(status.expiresAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : null

  return (
    <div className="page-enter space-y-6">
      <header className="glass-hero rounded-[2rem] p-6 sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-muted-foreground">
              <Crown className="size-3.5" /> Private
            </p>
            <h1 className="mt-2 text-4xl tracking-tight text-display sm:text-5xl">CEO</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {isLoading
                ? 'Loading…'
                : `${vehicles.length} vehicle${vehicles.length === 1 ? '' : 's'} kept off the main list`}
              {until ? ` · unlocked until ${until}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="lg" onClick={() => void lockNow()} disabled={lock.isPending}>
              <Lock /> Lock
            </Button>
            <Button
              size="lg"
              onClick={() => {
                setEditing(null)
                setFormOpen(true)
              }}
            >
              <Plus /> Check in vehicle
            </Button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {figures.map((figure) => (
            <div key={figure.label} className="rounded-2xl border border-white/40 bg-white/30 px-4 py-3">
              <span className="block text-2xl font-light tabular-nums tracking-tight">
                {isLoading ? '—' : figure.value}
              </span>
              <span className="block text-xs text-muted-foreground">{figure.label}</span>
            </div>
          ))}
        </div>
      </header>

      {isError ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <BrandStrip
          groups={groups}
          isLoading={isLoading}
          activeSlug={brandSlug}
          hrefFor={(slug) => (slug === brandSlug ? '/ceo' : `/ceo?brand=${slug}`)}
          description="Tap a logo to see every one of that brand, in full."
        />
      )}

      {activeBrand ? (
        <div className="flex flex-wrap items-center gap-3">
          <BrandLogo brand={activeBrand} className="size-10" />
          <h2 className="text-xl font-semibold tracking-tight">{activeBrand.name}</h2>
          <span className="text-sm text-muted-foreground">
            {shown.length} vehicle{shown.length === 1 ? '' : 's'}
          </span>
          <button
            type="button"
            onClick={clearBrand}
            className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-white/40 bg-white/30 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-white/55"
          >
            <X className="size-3.5" /> All brands
          </button>
        </div>
      ) : null}

      {isLoading || isError ? null : vehicles.length === 0 ? (
        <EmptyState
          icon={Crown}
          title="Nothing on the CEO page yet"
          description='Check a vehicle in and choose "CEO" under "File under". It will show here and nowhere else.'
          action={
            <Button onClick={() => setFormOpen(true)}>
              <Plus /> Check in vehicle
            </Button>
          }
        />
      ) : shown.length === 0 ? (
        <EmptyState
          icon={Crown}
          title={`No ${activeBrand?.name ?? 'vehicles'} here`}
          action={
            <Button variant="outline" onClick={clearBrand}>
              Show all brands
            </Button>
          }
        />
      ) : (
        <div className={cn('grid grid-cols-1 gap-4 lg:grid-cols-2')}>
          {shown.map((vehicle) => (
            <CeoVehicleCard
              key={vehicle.id}
              vehicle={vehicle}
              photoUrls={photoUrls}
              today={today}
              onEdit={(v) => {
                setEditing(v)
                setFormOpen(true)
              }}
              onMove={(v) =>
                setMovement({ vehicle: v, eventType: v.status === 'in_stock' ? 'released' : 'checked_in' })
              }
              onSell={(v) => setMovement({ vehicle: v, eventType: 'sold' })}
            />
          ))}
        </div>
      )}

      <VehicleFormDialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open)
          if (!open) setEditing(null)
        }}
        vehicle={editing}
        defaultCeo
      />
      <MovementDialog
        open={movement !== null}
        onOpenChange={(open) => {
          if (!open) setMovement(null)
        }}
        vehicle={movement?.vehicle ?? null}
        eventType={movement?.eventType ?? 'released'}
      />
    </div>
  )
}
