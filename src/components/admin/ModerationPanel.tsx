import { useState } from 'react';
import { BadgeCheck, Check, EyeOff, MessageSquareText, Star, Trash2, X } from 'lucide-react';
import { useReviews } from '../../context/ReviewsContext';
import { useStore } from '../../context/StoreContext';
import { formatDate } from '../../lib/format';
import {
  answerProductQuestion,
  deleteProductQuestion,
  setQuestionStatus,
  useQuestions,
} from '../../lib/qaStore';
import type { QuestionStatus, ReviewModerationStatus } from '../../types';
import { EmptyState, Panel, Pill, Segmented } from './ui';
import ConfirmDialog, { type DialogRequest } from './ConfirmDialog';

export default function ModerationPanel() {
  const { reviews, setReviewStatus, setReviewVerified, removeReview } = useReviews();
  const questions = useQuestions();
  const { notify } = useStore();

  const [reviewFilter, setReviewFilter] = useState<'all' | ReviewModerationStatus>('all');
  const [qaFilter, setQaFilter] = useState<'all' | QuestionStatus>('all');
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>({});
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogRequest | null>(null);

  const requestDeleteReview = (review: (typeof reviews)[number]) => {
    setDialog({
      title: { en: 'Delete this review?', ar: 'حذف هذا التقييم؟' },
      body: {
        en: `Review from ${review.name} (${review.rating}/5) will be removed from the storefront and Admin. Customer photos are not deleted from shared storage.`,
        ar: `سيُحذف تقييم ${review.name} (${review.rating}/5) من المتجر ولوحة الإدارة. لا تُحذف صور العملاء من التخزين المشترك.`,
      },
      confirm: { en: 'Delete review', ar: 'حذف التقييم' },
      danger: true,
      onConfirm: () => {
        if (deletingId) return;
        setDeletingId(review.id);
        try {
          removeReview(review.id);
          notify('Review deleted.');
        } finally {
          setDeletingId(null);
        }
      },
    });
  };

  const requestDeleteQuestion = (qa: (typeof questions)[number]) => {
    setDialog({
      title: { en: 'Delete this question?', ar: 'حذف هذا السؤال؟' },
      body: {
        en: `Question from ${qa.authorName}: “${qa.question.slice(0, 120)}${qa.question.length > 120 ? '…' : ''}” will be removed.`,
        ar: `سيُحذف سؤال ${qa.authorName}: «${qa.question.slice(0, 120)}${qa.question.length > 120 ? '…' : ''}».`,
      },
      confirm: { en: 'Delete question', ar: 'حذف السؤال' },
      danger: true,
      onConfirm: () => void deleteQuestion(qa.id),
    });
  };

  const deleteQuestion = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    try {
      const ok = await deleteProductQuestion(id);
      notify(ok ? 'Question deleted.' : 'Question deleted here; the cloud delete did not complete.');
    } finally {
      setDeletingId(null);
    }
  };

  const visibleReviews =
    reviewFilter === 'all' ? reviews : reviews.filter((r) => r.status === reviewFilter);

  const visibleQuestions =
    qaFilter === 'all' ? questions : questions.filter((q) => q.status === qaFilter);

  return (
    <div className="space-y-6">
      <Panel
        title="Customer Reviews Moderation"
        description="Only approved reviews appear on product pages and testimonials. Verified Buyer requires a confirmed order."
        action={
          <Segmented
            value={reviewFilter}
            onChange={setReviewFilter}
            options={[
              { id: 'all', label: 'All', count: reviews.length },
              { id: 'pending', label: 'Pending', count: reviews.filter((r) => r.status === 'pending').length },
              { id: 'approved', label: 'Approved', count: reviews.filter((r) => r.status === 'approved').length },
              { id: 'rejected', label: 'Rejected', count: reviews.filter((r) => r.status === 'rejected').length },
            ]}
          />
        }
      >
        {visibleReviews.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={Star}
              title="No reviews in this filter"
              body="Visitor reviews arrive here with pending status until staff approve them."
            />
          </div>
        ) : (
          <ul className="divide-y divide-hairline">
            {visibleReviews.map((review) => (
              <li key={review.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 gap-3">
                  {review.photo ? (
                    <img src={review.photo} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                  ) : (
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sand text-gold-ink">
                      <Star className="h-4 w-4" aria-hidden="true" />
                    </span>
                  )}

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[12.5px] font-bold text-ink">
                        {review.name} · {review.rating}/5
                      </p>
                      <Pill
                        tone={
                          review.status === 'approved'
                            ? 'emerald'
                            : review.status === 'rejected'
                              ? 'terracotta'
                              : 'gold'
                        }
                      >
                        {review.status}
                      </Pill>
                      {review.verified && (
                        <Pill tone="emerald">
                          <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                          Verified Buyer
                        </Pill>
                      )}
                    </div>
                    <p className="mt-0.5 text-[10.5px] text-stone">
                      {review.targetType}: {review.targetId}
                      {review.city ? ` · ${review.city}` : ''}
                      {review.orderRef ? ` · Order Ref: ${review.orderRef}` : ''}
                      {` · ${formatDate(review.createdAt)}`}
                    </p>
                    <p className="mt-1.5 text-[12px] leading-relaxed text-ink/85">{review.text}</p>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  {review.status !== 'approved' && (
                    <button
                      type="button"
                      onClick={() => {
                        setReviewStatus(review.id, 'approved');
                        notify('Review approved.');
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-emerald px-3 py-1.5 text-[10.5px] font-semibold text-ivory hover:bg-emerald-deep"
                    >
                      <Check className="h-3 w-3" aria-hidden="true" />
                      Approve
                    </button>
                  )}
                  {review.status !== 'rejected' && (
                    <button
                      type="button"
                      onClick={() => {
                        setReviewStatus(review.id, 'rejected');
                        notify('Review rejected.');
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-terracotta/30 px-3 py-1.5 text-[10.5px] font-semibold text-terracotta hover:bg-terracotta/10"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                      Reject
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setReviewVerified(review.id, !review.verified)}
                    className="rounded-full border border-hairline px-3 py-1.5 text-[10.5px] font-medium text-stone hover:border-emerald hover:text-emerald"
                  >
                    {review.verified ? 'Remove Verified' : 'Verify Purchase'}
                  </button>
                  <button
                    type="button"
                    disabled={deletingId === review.id}
                    onClick={() => requestDeleteReview(review)}
                    aria-label="Delete review"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-hairline text-stone hover:border-terracotta hover:text-terracotta disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title="Product Questions & Answers"
        description="Answer visitor product questions and publish or hide them from product pages."
        action={
          <Segmented
            value={qaFilter}
            onChange={setQaFilter}
            options={[
              { id: 'all', label: 'All', count: questions.length },
              { id: 'pending', label: 'Pending', count: questions.filter((q) => q.status === 'pending').length },
              { id: 'published', label: 'Published', count: questions.filter((q) => q.status === 'published').length },
              { id: 'hidden', label: 'Hidden', count: questions.filter((q) => q.status === 'hidden').length },
            ]}
          />
        }
      >
        {visibleQuestions.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={MessageSquareText}
              title="No questions in this filter"
              body="Questions submitted on product or bird pages appear here for staff answers."
            />
          </div>
        ) : (
          <ul className="divide-y divide-hairline">
            {visibleQuestions.map((qa) => {
              const currentDraft = draftAnswers[qa.id] ?? qa.answer ?? '';
              return (
                <li key={qa.id} className="space-y-2.5 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[12.5px] font-bold text-ink">{qa.authorName}</span>
                      <Pill
                        tone={
                          qa.status === 'published'
                            ? 'emerald'
                            : qa.status === 'hidden'
                              ? 'stone'
                              : 'gold'
                        }
                      >
                        {qa.status}
                      </Pill>
                      <span className="text-[10.5px] text-stone">
                        {qa.targetType}: {qa.targetId} · {formatDate(qa.createdAt)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {qa.status !== 'hidden' && (
                        <button
                          type="button"
                          onClick={() => void setQuestionStatus(qa.id, 'hidden')}
                          className="inline-flex items-center gap-1 rounded-full border border-hairline px-2.5 py-1 text-[10.5px] text-stone hover:text-ink"
                        >
                          <EyeOff className="h-3 w-3" aria-hidden="true" />
                          Hide
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={deletingId === qa.id}
                        onClick={() => requestDeleteQuestion(qa)}
                        aria-label="Delete question"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-hairline text-stone hover:border-terracotta hover:text-terracotta disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <p className="text-[12px] font-medium text-ink">Q: {qa.question}</p>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <textarea
                      rows={2}
                      value={currentDraft}
                      onChange={(event) =>
                        setDraftAnswers((prev) => ({ ...prev, [qa.id]: event.target.value }))
                      }
                      placeholder="Write care desk answer…"
                      className="input-field flex-1 resize-none !py-2 text-[12px]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        void answerProductQuestion(qa.id, currentDraft, 'PawNest Care Team', 'published').then(
                          () => notify('Answer saved & published.'),
                        );
                      }}
                      className="btn-primary shrink-0 self-start px-4 py-2 text-[11px]"
                    >
                      Save & Publish
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      <ConfirmDialog request={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
