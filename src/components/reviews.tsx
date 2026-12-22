"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, Textarea } from "@/components/ui/primitives";
import { api } from "@/lib/client/api";
import { toast } from "@/components/toast";
import { cn } from "@/lib/utils";

export interface RatingSummaryProps {
  average: number | null;
  count: number;
}

/** "★ 4.6 (12)" — or "New" when nobody has rated yet. */
export function RatingBadge({ rating, className }: { rating: RatingSummaryProps | null | undefined; className?: string }) {
  if (!rating || rating.count === 0 || rating.average == null) return <span className={cn("inline-flex items-center gap-1 text-xs text-slate-500", className)}>No ratings yet</span>;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-semibold text-amber-700", className)} data-testid="rating-badge" title={`${rating.average} out of 5 from ${rating.count} review${rating.count === 1 ? "" : "s"}`}>
      <Star className="size-3.5 fill-amber-400 text-amber-400" /> {rating.average.toFixed(1)} <span className="font-normal text-slate-500">({rating.count})</span>
    </span>
  );
}

export function Stars({ value, size = "sm" }: { value: number; size?: "sm" | "lg" }) {
  return (
    <span className="inline-flex" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={cn(size === "lg" ? "size-5" : "size-3.5", n <= value ? "fill-amber-400 text-amber-400" : "text-slate-300")} />
      ))}
    </span>
  );
}

interface ReviewData {
  rating: number;
  comment: string | null;
}

/**
 * After delivery: the agency rates the driver, the driver rates the agency. Shows the other side's review of you too.
 * `subject` is who is being reviewed ("the driver" / "the agency").
 */
export function TripReviewCard({ tripId, subject, mine, theirs, canReview }: { tripId: string; subject: string; mine: ReviewData | null; theirs: ReviewData | null; canReview: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(!mine);
  const [rating, setRating] = useState(mine?.rating ?? 0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState(mine?.comment ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!canReview && !mine && !theirs) return null;

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/trips/${tripId}/review`, { json: { rating, comment: comment.trim() || undefined } });
      toast.success(mine ? "Review updated" : "Thanks · your review is saved");
      setEditing(false);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-3 p-4" data-testid="trip-review">
      <p className="font-semibold">Rate {subject}</p>
      {mine && !editing ? (
        <div className="space-y-1 text-sm">
          <div className="flex items-center justify-between gap-2">
            <Stars value={mine.rating} size="lg" />
            {canReview && (
              <button type="button" className="text-xs text-brand-700 underline" onClick={() => setEditing(true)}>
                Change
              </button>
            )}
          </div>
          {mine.comment && <p className="text-slate-600">“{mine.comment}”</p>}
        </div>
      ) : canReview ? (
        <div className="space-y-3">
          <div className="flex gap-1" onMouseLeave={() => setHover(0)} role="radiogroup" aria-label="Stars">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={rating === n}
                aria-label={`${n} star${n === 1 ? "" : "s"}`}
                className="flex size-12 items-center justify-center rounded-lg hover:bg-amber-50"
                onMouseEnter={() => setHover(n)}
                onClick={() => setRating(n)}
                data-testid={`star-${n}`}
              >
                <Star className={cn("size-8", n <= (hover || rating) ? "fill-amber-400 text-amber-400" : "text-slate-300")} />
              </button>
            ))}
          </div>
          <Textarea placeholder="Comment (optional), e.g. on time and careful with the goods" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} aria-label="Comment" />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Button size="lg" variant="brand" className="w-full" disabled={rating === 0} loading={busy} onClick={send} data-testid="submit-review">
            {mine ? "Update review" : "Send review"}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-slate-500">You can rate {subject} once the load is delivered.</p>
      )}
      {theirs && (
        <div className="border-t border-navy-50 pt-3 text-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">Their review of you</p>
          <Stars value={theirs.rating} />
          {theirs.comment && <p className="mt-1 text-slate-600">“{theirs.comment}”</p>}
        </div>
      )}
    </Card>
  );
}

/** A list of reviews about the driver / agency (profile pages). */
export function ReviewList({ reviews, timezone }: { reviews: { id: string; rating: number; comment: string | null; createdAt: string; by: string }[]; timezone: string }) {
  if (reviews.length === 0) return <p className="text-sm text-slate-500">No reviews yet. They appear here after delivered trips.</p>;
  return (
    <ul className="divide-y divide-navy-50" data-testid="review-list">
      {reviews.map((r) => (
        <li key={r.id} className="py-2 text-sm">
          <div className="flex items-center justify-between gap-2">
            <Stars value={r.rating} />
            <span className="text-xs text-slate-500">{new Date(r.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: timezone })}</span>
          </div>
          {r.comment && <p className="mt-1 text-slate-700">“{r.comment}”</p>}
          <p className="text-xs text-slate-500">{r.by}</p>
        </li>
      ))}
    </ul>
  );
}
