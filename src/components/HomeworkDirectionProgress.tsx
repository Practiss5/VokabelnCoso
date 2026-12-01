import type { HwPart } from "@/lib/vocab";

/** Read-only detail from the same answers used for homework completion. */
export function HomeworkDirectionProgress({ part }: { part: HwPart }) {
  if (!part.directions?.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm font-semibold text-primary" aria-label="Progression du QCM par sens">
      {part.directions.map((direction, i) => (
        <span key={direction.key}>
          {i > 0 && <span aria-hidden className="mr-3 text-muted-foreground">·</span>}
          {direction.got}/{direction.total} {direction.label}
        </span>
      ))}
    </div>
  );
}