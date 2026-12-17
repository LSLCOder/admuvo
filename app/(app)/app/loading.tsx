export default function Loading() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="Loading">
      <div className="h-9 w-40 rounded-input bg-stage" />
      <div className="h-48 rounded-card bg-stage" />
    </div>
  )
}
