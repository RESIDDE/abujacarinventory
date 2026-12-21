import type { VehicleWithOwner } from '@/types/database'

/** Everything a vehicle can be found by, as one lower-case string. */
export function searchHaystack(vehicle: VehicleWithOwner) {
  return [
    vehicle.make,
    vehicle.model,
    vehicle.body_type,
    vehicle.vin,
    vehicle.color,
    vehicle.plate_number,
    vehicle.year,
    vehicle.owner?.full_name,
    vehicle.owner?.phone_primary,
    vehicle.owner?.phone_secondary,
    vehicle.buyer?.full_name,
    vehicle.buyer?.phone_primary,
    vehicle.buyer?.phone_secondary,
    vehicle.buyer_name,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}
