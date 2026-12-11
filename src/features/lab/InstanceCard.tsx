import * as React from "react"
import { ExternalLink as ExternalIcon, Radio, Server } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Panel, PanelTitle } from "@/components/wb"
import { useToast } from "@/components/Toaster"
import { isConnectedInstance, liveConnection, normalizeInstanceUrl, setInstance } from "@/lib/workbench"
import type { TraineeProfile } from "@/domain/records"

/**
 * The trainee's own ServiceNow developer instance (PDI). Labs are built there
 * and validated there; each trainee has their own, so results belong to one
 * person and nobody overwrites anybody else's work.
 */
export function InstanceCard({ profile, compact = false }: { profile: TraineeProfile; compact?: boolean }) {
  const [open, setOpen] = React.useState(false)
  const url = profile.instanceUrl

  return (
    <Panel>
      <PanelTitle
        hint={compact ? undefined : "Every lab is built and validated on your own developer instance."}
        action={
          <Button size="sm" variant={url ? "ghost" : "default"} onClick={() => setOpen(true)}>
            {url ? "Change" : "Register instance"}
          </Button>
        }
      >
        My developer instance
      </PanelTitle>
      {url ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid size-9 place-items-center rounded-lg bg-primary/10 text-primary">
            <Server className="size-4" />
          </span>
          <div className="min-w-48 flex-1">
            <div className="num truncate text-sm font-medium" title={url}>
              {url.replace("https://", "")}
            </div>
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              {isConnectedInstance(url) ? (
                <>
                  <Radio className="size-3 text-success" /> Live validation · you work as {profile.instanceUser}
                </>
              ) : (
                <>Simulated validation (not connected) · you work as {profile.instanceUser}</>
              )}
            </div>
          </div>
          <Button asChild size="sm" variant="outline">
            <a href={url} target="_blank" rel="noopener noreferrer">
              Open instance
              <ExternalIcon className="size-3.5" />
            </a>
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          No instance registered yet. Request a free Personal Developer Instance at{" "}
          <a
            className="text-primary underline-offset-4 hover:underline"
            href="https://developer.servicenow.com/dev.do"
            target="_blank"
            rel="noopener noreferrer"
          >
            developer.servicenow.com
          </a>
          , then register its address here.
        </p>
      )}
      {!compact && url && (
        <p className="mt-3 text-xs text-muted-foreground">
          Developer instances sleep when idle. If yours does not open, wake it from developer.servicenow.com first.
        </p>
      )}
      <InstanceDialog key={open ? "open" : "closed"} open={open} onOpenChange={setOpen} profile={profile} />
    </Panel>
  )
}

export function InstanceDialog({
  open,
  onOpenChange,
  profile,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  profile: TraineeProfile
}) {
  const toast = useToast()
  const [value, setValue] = React.useState(profile.instanceUrl ?? "")
  const [user, setUser] = React.useState(profile.instanceUser)
  const [error, setError] = React.useState("")
  const [userError, setUserError] = React.useState("")

  const live = liveConnection()
  const save = (e: React.FormEvent) => {
    e.preventDefault()
    const url = normalizeInstanceUrl(value)
    if (!url) {
      setError("Enter your instance address, like https://dev123456.service-now.com")
      return
    }
    if (!/^[A-Za-z0-9._@-]{1,80}$/.test(user.trim())) {
      setUserError("Enter the user name you sign in to ServiceNow with, like aryan.malhotra")
      return
    }
    setInstance(profile.id, url, user)
    toast("Instance registered", "success")
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={save} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Register your developer instance</DialogTitle>
            <DialogDescription>
              The address of your Personal Developer Instance. The validation app must be installed on it; your trainer
              will help with that in week 1.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="instance-url">Instance address</Label>
            <Input
              id="instance-url"
              placeholder="https://dev123456.service-now.com"
              value={value}
              onChange={(e) => {
                setValue(e.target.value)
                setError("")
              }}
              aria-invalid={!!error}
              aria-describedby={error ? "instance-error" : undefined}
            />
            {error && (
              <p id="instance-error" className="text-xs text-danger">
                {error}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="instance-user">Your ServiceNow user name</Label>
            <Input
              id="instance-user"
              placeholder="aryan.malhotra"
              autoComplete="username"
              value={user}
              onChange={(e) => {
                setUser(e.target.value)
                setUserError("")
              }}
              aria-invalid={!!userError}
              aria-describedby={userError ? "instance-user-error" : "instance-user-hint"}
            />
            {userError ? (
              <p id="instance-user-error" className="text-xs text-danger">
                {userError}
              </p>
            ) : (
              <p id="instance-user-hint" className="text-xs text-muted-foreground">
                The user you sign in to ServiceNow with. Week 1&apos;s labs grade the records this user creates.
              </p>
            )}
          </div>
          {live && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-success-soft px-3 py-2 text-xs text-success">
              <Radio className="size-3.5" />
              <span className="flex-1">
                Live validation is connected for <span className="font-medium">{live.instanceUrl.replace("https://", "")}</span>.
                Any other instance is simulated.
              </span>
              {!isConnectedInstance(value) && (
                <Button type="button" size="sm" variant="outline" onClick={() => setValue(live.instanceUrl)}>
                  Use it
                </Button>
              )}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
