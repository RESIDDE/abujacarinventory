import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { SELECT_WITH_OWNER, vehicleKeys } from '@/hooks/use-vehicles'
import { clearCeoToken, getCeoToken, setCeoToken } from '@/lib/ceo-session'
import { normalizeVehicle } from '@/lib/normalize'
import { supabase } from '@/lib/supabase'
import type { VehicleWithOwner } from '@/types/database'

export interface CeoStatus {
  /** A password has been set. */
  configured: boolean
  /** This device holds a live unlock. */
  unlocked: boolean
  expiresAt: string | null
  isAdmin: boolean
}

export const ceoKeys = {
  status: ['ceo-status'] as const,
  // Under vehicleKeys.all, so every vehicle mutation refreshes it too.
  vehicles: [...vehicleKeys.all, 'ceo'] as const,
}

/** What the server says about the CEO page, for this device. */
export function useCeoStatus() {
  return useQuery({
    queryKey: ceoKeys.status,
    // An unlock expires on the server; checking every minute means the page
    // locks itself rather than quietly showing an empty list.
    refetchInterval: 60_000,
    staleTime: 0,
    queryFn: async (): Promise<CeoStatus> => {
      const { data, error } = await supabase.rpc('vi_ceo_status')
      if (error) throw error
      const row = (data ?? {}) as Record<string, unknown>
      const status: CeoStatus = {
        configured: row.configured === true,
        unlocked: row.unlocked === true,
        expiresAt: typeof row.expires_at === 'string' ? row.expires_at : null,
        isAdmin: row.is_admin === true,
      }
      // An expired or revoked token is worth nothing; stop sending it.
      if (!status.unlocked && getCeoToken()) clearCeoToken()
      return status
    },
  })
}

export function useCeoVehicles(enabled: boolean) {
  return useQuery({
    queryKey: ceoKeys.vehicles,
    enabled,
    queryFn: async (): Promise<VehicleWithOwner[]> => {
      const { data, error } = await supabase
        .from('vi_vehicles')
        .select(SELECT_WITH_OWNER)
        .eq('ceo_only', true)
        .order('created_at', { ascending: false })
      if (error) throw error
      return ((data ?? []) as Record<string, unknown>[]).map(normalizeVehicle)
    },
  })
}

export function useUnlockCeo() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (password: string) => {
      const { data, error } = await supabase.rpc('vi_ceo_unlock', { p_password: password })
      if (error) throw error
      const result = (data ?? {}) as { ok?: boolean; token?: string; error?: string }
      if (!result.ok || !result.token) throw new Error(result.error ?? 'Could not unlock the CEO page.')
      setCeoToken(result.token)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ceoKeys.status })
      void queryClient.invalidateQueries({ queryKey: vehicleKeys.all })
    },
  })
}

export function useLockCeo() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      // Revoked on the server first, while this request still carries it.
      await supabase.rpc('vi_ceo_lock')
      clearCeoToken()
    },
    onSettled: () => {
      clearCeoToken()
      queryClient.removeQueries({ queryKey: ceoKeys.vehicles })
      void queryClient.invalidateQueries({ queryKey: ceoKeys.status })
    },
  })
}

export function useSetCeoPassword() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (password: string) => {
      const { error } = await supabase.rpc('vi_ceo_set_password', { p_password: password })
      if (error) throw error
      // Setting it locks every device, this one included.
      clearCeoToken()
    },
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ceoKeys.vehicles })
      void queryClient.invalidateQueries({ queryKey: ceoKeys.status })
    },
  })
}
