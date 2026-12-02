import {
  ArrowDownLeft,
  ArrowUpRight,
  ExternalLink,
  Package,
  Pencil,
  Phone,
  Tag,
} from 'lucide-react'
import { Link } from 'react-router-dom'

import { BrandLogo } from '@/components/brands/brand-logo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { daysBetween } from '@/lib/brand-record'
import { vehicleBrand } from '@/lib/brands'
import { CONDITION_LABEL, REGISTRATION_LABEL, STATUS_LABEL } from '@/lib/constants'
import {
  formatDate,
  formatMileage,
  formatNaira,
  telHref,
  vehicleTitle,
} from '@/lib/format'
import { cn } from '@/lib/utils'
import type { VehicleWithOwner } from '@/types/database'

interface CeoVehicleCardProps {
  vehicle: VehicleWithOwner
  /** Signed URLs by storage path, resolved once for the whole page. */
  photoUrls: Record<string, string>
  /** yyyy-MM-dd, for "days in yard". Passed in so rendering stays pure. */
  today: string
  onEdit: (vehicle: VehicleWithOwner) => void
  onMove: (vehicle: VehicleWithOwner) => void
  onSell: (vehicle: VehicleWithOwner) => void
}

function Item({
  label,
  children,
  className,
}: {
  label: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('min-w-0', className)}>
      <dt className="text-[0.7rem] text-muted-foreground">{label}</dt>
      <dd className="break-words text-sm font-medium">{children}</dd>
    </div>
  )
}

/**
 * One CEO vehicle with everything on record about it laid open: no clicking
 * through to find whether the duty was paid or who has the keys.
 */
export function CeoVehicleCard({
  vehicle: v,
  photoUrls,
  today,
  onEdit,
  onMove,
  onSell,
}: CeoVehicleCardProps) {
  const brand = vehicleBrand(v.make)
  const inStock = v.status === 'in_stock'
  const sold = v.status === 'sold'
  const held = inStock ? daysBetween(v.intake_date, today) : null
  const buyer = v.buyer?.full_name ?? v.buyer_name

  return (
    <article className="glass-tile-solid flex flex-col gap-4 rounded-[1.75rem] p-5">
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <BrandLogo brand={brand} className="size-11" />
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold tracking-tight">{vehicleTitle(v)}</h3>
            <p className="truncate text-xs text-muted-foreground">
              {[v.color, v.plate_number].filter(Boolean).join(' · ') || 'No plate recorded'}
            </p>
          </div>
        </div>
        <Badge variant={inStock ? 'inStock' : 'released'} className="shrink-0">
          {STATUS_LABEL[v.status]}
        </Badge>
      </header>

      {v.photos.length > 0 ? (
        <ul className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1">
          {v.photos.map((photo) => (
            <li key={photo.path} className="shrink-0">
              <a href={photoUrls[photo.path]} target="_blank" rel="noreferrer">
                <img
                  src={photoUrls[photo.path]}
                  alt="Vehicle"
                  loading="lazy"
                  className="h-24 w-36 rounded-xl border border-white/45 bg-white/30 object-cover"
                />
              </a>
            </li>
          ))}
        </ul>
      ) : null}

      <div
        className={cn(
          'flex items-center justify-between gap-3 rounded-2xl border px-4 py-2.5',
          v.customs_duty_paid === false
            ? 'border-destructive/50 bg-[hsl(4_70%_92%/.75)]'
            : v.customs_duty_paid
              ? 'border-primary/50 bg-primary/25'
              : 'border-white/40 bg-white/30',
        )}
      >
        <span className="text-xs uppercase tracking-wide text-muted-foreground">Customs duty</span>
        <span className={cn('text-sm font-semibold', v.customs_duty_paid === false && 'text-destructive')}>
          {v.customs_duty_paid === null ? 'Not recorded' : v.customs_duty_paid ? 'Paid' : 'Not paid'}
          {v.customs_duty_amount !== null ? ` · ${formatNaira(v.customs_duty_amount)}` : ''}
        </span>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        <Item label="Make">{v.make}</Item>
        <Item label="Model">{v.model}</Item>
        <Item label="Year">{v.year ?? '—'}</Item>
        <Item label="Body type">{v.body_type ?? '—'}</Item>
        <Item label="Colour">{v.color ?? '—'}</Item>
        <Item label="Plate">{v.plate_number ?? '—'}</Item>
        <Item label="VIN" className="col-span-2 sm:col-span-3">
          <span className="font-mono">{v.vin ?? '—'}</span>
        </Item>
        <Item label="Condition">{v.condition ? CONDITION_LABEL[v.condition] : '—'}</Item>
        <Item label="Mileage">{formatMileage(v.mileage, v.mileage_unit)}</Item>
        <Item label="Keys held">{v.keys_count}</Item>
        <Item label="Registration" className="col-span-2">
          {v.registration ? REGISTRATION_LABEL[v.registration] : '—'}
        </Item>
        <Item label="Interior">{v.interior ?? '—'}</Item>
        <Item label="Asking price">{formatNaira(v.price)}</Item>
        <Item label="Checked in">
          {formatDate(v.intake_date)}
          {held !== null ? (
            <span className="block text-xs font-normal text-muted-foreground">
              {held === 0 ? 'Arrived today' : `${held} day${held === 1 ? '' : 's'} in yard`}
            </span>
          ) : null}
        </Item>
        <Item label={sold ? 'Left (sold)' : 'Released'}>{formatDate(v.released_date)}</Item>
        {sold ? (
          <>
            <Item label="Sold for">{formatNaira(v.sale_price ?? v.price)}</Item>
            <Item label="Sold on">{formatDate(v.sold_date)}</Item>
            <Item label="Buyer">
              {buyer ?? '—'}
              {v.buyer ? (
                <a
                  href={telHref(v.buyer.phone_primary)}
                  className="block text-xs font-normal text-muted-foreground hover:text-foreground"
                >
                  {v.buyer.phone_primary}
                </a>
              ) : null}
            </Item>
          </>
        ) : null}
      </dl>

      {v.owner ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/40 bg-white/30 px-4 py-2.5">
          <div className="min-w-0">
            <p className="text-[0.7rem] text-muted-foreground">Owner</p>
            <p className="truncate text-sm font-medium">{v.owner.full_name}</p>
          </div>
          <a
            href={telHref(v.owner.phone_primary)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/50 bg-white/50 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-white/75"
          >
            <Phone className="size-3.5" />
            {v.owner.phone_primary}
          </a>
        </div>
      ) : null}

      <div>
        <p className="mb-1.5 flex items-center gap-1.5 text-[0.7rem] text-muted-foreground">
          <Package className="size-3" /> Arrived with
        </p>
        {v.belongings.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nothing recorded.</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {v.belongings.map((item, index) => (
              <li
                key={`${item.item}-${index}`}
                className="rounded-full border border-white/45 bg-white/35 px-2.5 py-1 text-xs"
                title={item.note ?? undefined}
              >
                {item.item} ×{item.qty}
              </li>
            ))}
          </ul>
        )}
      </div>

      {v.notes ? (
        <p className="whitespace-pre-line rounded-2xl border border-white/40 bg-white/20 px-4 py-2.5 text-sm">
          {v.notes}
        </p>
      ) : null}

      <div className="mt-auto flex flex-wrap gap-2 border-t border-white/40 pt-3">
        <Button variant="outline" size="sm" asChild>
          <Link to={`/vehicles/${v.id}`}>
            <ExternalLink /> Full record
          </Link>
        </Button>
        <Button variant="outline" size="sm" onClick={() => onEdit(v)}>
          <Pencil /> Edit
        </Button>
        {!sold ? (
          <Button variant={inStock ? 'default' : 'outline'} size="sm" onClick={() => onMove(v)}>
            {inStock ? (
              <>
                <ArrowUpRight /> Release
              </>
            ) : (
              <>
                <ArrowDownLeft /> Check back in
              </>
            )}
          </Button>
        ) : null}
        <Button variant="outline" size="sm" onClick={() => onSell(v)}>
          <Tag /> {sold ? 'Correct sale' : 'Sold'}
        </Button>
      </div>
    </article>
  )
}
