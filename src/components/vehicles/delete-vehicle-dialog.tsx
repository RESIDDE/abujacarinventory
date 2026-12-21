import { toast } from 'sonner'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useDeleteVehicle } from '@/hooks/use-vehicles'
import { describeDbError } from '@/lib/errors'
import { vehicleTitle } from '@/lib/format'
import type { VehicleWithOwner } from '@/types/database'

/** Confirms, then deletes. Open whenever there is a vehicle to ask about. */
export function DeleteVehicleDialog({
  vehicle,
  onClose,
}: {
  vehicle: VehicleWithOwner | null
  onClose: () => void
}) {
  const deleteVehicle = useDeleteVehicle()

  const confirmDelete = async () => {
    if (!vehicle) return
    try {
      await deleteVehicle.mutateAsync(vehicle.id)
      toast.success('Vehicle deleted')
    } catch (err) {
      toast.error(describeDbError(err))
    } finally {
      onClose()
    }
  }

  return (
    <AlertDialog
      open={vehicle !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this vehicle?</AlertDialogTitle>
          <AlertDialogDescription>
            {vehicle ? vehicleTitle(vehicle) : ''} and its whole movement history will be
            removed permanently. The owner stays on record.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleteVehicle.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={deleteVehicle.isPending}
            onClick={(event) => {
              event.preventDefault()
              void confirmDelete()
            }}
          >
            Delete vehicle
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
