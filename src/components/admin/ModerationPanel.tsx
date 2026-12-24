import { useState } from 'react';
import { BadgeCheck, Check, EyeOff, MessageSquareText, Star, Trash2, X } from 'lucide-react';
import { useReviews } from '../../context/ReviewsContext';
import { useLocale } from '../../context/LocaleContext';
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
  const { L } = useLocale();
  const { reviews, setReviewStatus, setReviewVerified, removeReview } = useReviews();
  const questions = useQuestions();
  const { notify } = useStore();

  const [reviewFilter, setReviewFilter] = useState<'all' | ReviewModerationStatus>('all');
  const [qaFilter, setQaFilter] = useState<'all' | QuestionStatus>('all');
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>({});
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogRequest | null>(null);

  const reviewStatusLabel = (status: ReviewModerationStatus): string =>
    status === 'approved'
      ? L({ en: 'approved', ar: 'تمت الموافقة' })
      : status === 'rejected'
        ? L({ en: 'rejected', ar: 'مرفوض' })
        : L({ en: 'pending', ar: 'قيد الانتظار' });

  const questionStatusLabel = (status: QuestionStatus): string =>
    status === 'published'
      ? L({ en: 'published', ar: 'منشور' })
      : status === 'hidden'
        ? L({ en: 'hidden', ar: 'مخفي' })
        : L({ en: 'pending', ar: 'قيد الانتظار' });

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
          notify(L({ en: 'Review deleted.', ar: 'تم حذف التقييم.' }));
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
      notify(
        ok
          ? L({ en: 'Question deleted.', ar: 'تم حذف السؤال.' })
          : L({
              en: 'Question deleted here; the cloud delete did not complete.',
              ar: 'حُذف السؤال من هذا الجهاز، لكن الحذف من السحابة لم يكتمل.',
            }),
      );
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
        title={L({ en: 'Customer Reviews Moderation', ar: 'مراجعة تقييمات العملاء' })}
        description={L({
          en: 'Only approved reviews appear on product pages and testimonials. Verified Buyer requires a confirmed order.',
          ar: 'لا تظهر في صفحات المنتجات والشهادات إلا التقييمات الموافق عليها. وشارة «مشترٍ موثّق» تتطلب طلبًا مؤكدًا.',
        })}
        action={
          <Segmented
            value={reviewFilter}
            onChange={setReviewFilter}
            options={[
              { id: 'all', label: L({ en: 'All', ar: 'الكل' }), count: reviews.length },
              { id: 'pending', label: L({ en: 'Pending', ar: 'قيد الانتظار' }), count: reviews.filter((r) => r.status === 'pending').length },
              { id: 'approved', label: L({ en: 'Approved', ar: 'تمت الموافقة' }), count: reviews.filter((r) => r.status === 'approved').length },
              { id: 'rejected', label: L({ en: 'Rejected', ar: 'مرفوض' }), count: reviews.filter((r) => r.status === 'rejected').length },
            ]}
          />
        }
      >
        {visibleReviews.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={Star}
              title={L({ en: 'No reviews in this filter', ar: 'لا توجد تقييمات في هذا التصنيف' })}
              body={L({
                en: 'Visitor reviews arrive here with pending status until staff approve them.',
                ar: 'تصل تقييمات الزوار إلى هنا بحالة «قيد الانتظار» حتى يوافق عليها الفريق.',
              })}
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
                        {reviewStatusLabel(review.status)}
                      </Pill>
                      {review.verified && (
                        <Pill tone="emerald">
                          <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                          {L({ en: 'Verified Buyer', ar: 'مشترٍ موثّق' })}
                        </Pill>
                      )}
                    </div>
                    <p className="mt-0.5 text-[10.5px] text-stone">
                      {review.targetType}: {review.targetId}
                      {review.city ? ` · ${review.city}` : ''}
                      {review.orderRef ? ` · ${L({ en: 'Order Ref', ar: 'رقم الطلب' })}: ${review.orderRef}` : ''}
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
                        notify(L({ en: 'Review approved.', ar: 'تمت الموافقة على التقييم.' }));
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-emerald px-3 py-1.5 text-[10.5px] font-semibold text-ivory hover:bg-emerald-deep"
                    >
                      <Check className="h-3 w-3" aria-hidden="true" />
                      {L({ en: 'Approve', ar: 'موافقة' })}
                    </button>
                  )}
                  {review.status !== 'rejected' && (
                    <button
                      type="button"
                      onClick={() => {
                        setReviewStatus(review.id, 'rejected');
                        notify(L({ en: 'Review rejected.', ar: 'تم رفض التقييم.' }));
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-terracotta/30 px-3 py-1.5 text-[10.5px] font-semibold text-terracotta hover:bg-terracotta/10"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                      {L({ en: 'Reject', ar: 'رفض' })}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setReviewVerified(review.id, !review.verified)}
                    className="rounded-full border border-hairline px-3 py-1.5 text-[10.5px] font-medium text-stone hover:border-emerald hover:text-emerald"
                  >
                    {review.verified
                      ? L({ en: 'Remove Verified', ar: 'إزالة التوثيق' })
                      : L({ en: 'Verify Purchase', ar: 'توثيق الشراء' })}
                  </button>
                  <button
                    type="button"
                    disabled={deletingId === review.id}
                    onClick={() => requestDeleteReview(review)}
                    aria-label={L({ en: 'Delete review', ar: 'حذف التقييم' })}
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
        title={L({ en: 'Product Questions & Answers', ar: 'أسئلة العملاء وأجوبتها' })}
        description={L({
          en: 'Answer visitor product questions and publish or hide them from product pages.',
          ar: 'أجب عن أسئلة الزوار على المنتجات، وانشرها أو أخفها من صفحات المنتجات.',
        })}
        action={
          <Segmented
            value={qaFilter}
            onChange={setQaFilter}
            options={[
              { id: 'all', label: L({ en: 'All', ar: 'الكل' }), count: questions.length },
              { id: 'pending', label: L({ en: 'Pending', ar: 'قيد الانتظار' }), count: questions.filter((q) => q.status === 'pending').length },
              { id: 'published', label: L({ en: 'Published', ar: 'منشور' }), count: questions.filter((q) => q.status === 'published').length },
              { id: 'hidden', label: L({ en: 'Hidden', ar: 'مخفي' }), count: questions.filter((q) => q.status === 'hidden').length },
            ]}
          />
        }
      >
        {visibleQuestions.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={MessageSquareText}
              title={L({ en: 'No questions in this filter', ar: 'لا توجد أسئلة في هذا التصنيف' })}
              body={L({
                en: 'Questions submitted on product or bird pages appear here for staff answers.',
                ar: 'تظهر هنا الأسئلة المرسلة من صفحات المنتجات أو الطيور لكي يجيب عنها الفريق.',
              })}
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
                        {questionStatusLabel(qa.status)}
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
                          {L({ en: 'Hide', ar: 'إخفاء' })}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={deletingId === qa.id}
                        onClick={() => requestDeleteQuestion(qa)}
                        aria-label={L({ en: 'Delete question', ar: 'حذف السؤال' })}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-hairline text-stone hover:border-terracotta hover:text-terracotta disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <p className="text-[12px] font-medium text-ink">
                    {L({ en: 'Q:', ar: 'س:' })} {qa.question}
                  </p>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <textarea
                      rows={2}
                      value={currentDraft}
                      onChange={(event) =>
                        setDraftAnswers((prev) => ({ ...prev, [qa.id]: event.target.value }))
                      }
                      placeholder={L({ en: 'Write care desk answer…', ar: 'اكتب رد فريق العناية…' })}
                      className="input-field flex-1 resize-none !py-2 text-[12px]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        void answerProductQuestion(qa.id, currentDraft, 'PawNest Care Team', 'published').then(
                          () => notify(L({ en: 'Answer saved & published.', ar: 'تم حفظ الرد ونشره.' })),
                        );
                      }}
                      className="btn-primary shrink-0 self-start px-4 py-2 text-[11px]"
                    >
                      {L({ en: 'Save & Publish', ar: 'حفظ ونشر' })}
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
