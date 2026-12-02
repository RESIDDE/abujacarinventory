import * as React from 'react'
import { Crown, Loader2, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'

import { Field } from '@/components/common/field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useCeoStatus, useSetCeoPassword } from '@/hooks/use-ceo'
import { describeDbError } from '@/lib/errors'

const MIN_LENGTH = 6

/**
 * Where an admin sets the CEO page's password. Everyone else sees whether one
 * is set, and that only an admin can change it. The database enforces that;
 * hiding the form is just not offering what would be refused.
 */
export function CeoPasswordSection() {
  const status = useCeoStatus()
  const setPassword = useSetCeoPassword()
  const [password, setPasswordValue] = React.useState('')
  const [confirm, setConfirm] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)

  const configured = status.data?.configured ?? false

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    if (password.length < MIN_LENGTH) {
      setError(`Use at least ${MIN_LENGTH} characters.`)
      return
    }
    if (password !== confirm) {
      setError('The two passwords do not match.')
      return
    }
    try {
      await setPassword.mutateAsync(password)
      setPasswordValue('')
      setConfirm('')
      toast.success(configured ? 'CEO password changed' : 'CEO password set', {
        description: 'The CEO page is now locked on every device until it is entered.',
      })
    } catch (err) {
      setError(describeDbError(err))
    }
  }

  return (
    <section className="glass-tile-solid rounded-[1.75rem] p-5 sm:p-6">
      <header className="mb-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide">
          <Crown className="size-4 text-muted-foreground" />
          CEO page
        </h2>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Vehicles filed under the CEO page stay off every other screen. Nobody can open it without
          this password.
        </p>
      </header>

      {status.isLoading ? (
        <Skeleton className="h-24 w-full" />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap gap-2">
            <Badge variant={configured ? 'inStock' : 'muted'}>
              {configured ? 'Password set' : 'No password yet'}
            </Badge>
            {status.data?.isAdmin ? (
              <Badge variant="default">
                <ShieldCheck className="size-3" /> You are an admin
              </Badge>
            ) : null}
          </div>

          {status.data?.isAdmin ? (
            <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2" noValidate>
              <Field label={configured ? 'New password' : 'Password'} htmlFor="ceoNew">
                <Input
                  id="ceoNew"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPasswordValue(event.target.value)}
                />
              </Field>
              <Field label="Type it again" htmlFor="ceoConfirm">
                <Input
                  id="ceoConfirm"
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                />
              </Field>
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                <Button type="submit" disabled={setPassword.isPending || !password}>
                  {setPassword.isPending ? <Loader2 className="animate-spin" /> : null}
                  {configured ? 'Change password' : 'Set password'}
                </Button>
                {error ? (
                  <p role="alert" className="text-xs text-destructive">
                    {error}
                  </p>
                ) : configured ? (
                  <p className="text-xs text-muted-foreground">
                    Changing it locks the CEO page on every device.
                  </p>
                ) : null}
              </div>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">
              Only an admin can set or change this password.
            </p>
          )}
        </>
      )}
    </section>
  )
}
