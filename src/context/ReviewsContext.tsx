import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { ReviewModerationStatus, UserReview } from '../types';
import { STORAGE_KEYS, driver } from '../lib/persistence';
import { announceMascotAction } from '../lib/mascotEvents';
import { readOrders } from '../lib/orders';
import { isConfirmedOrderMatch } from '../lib/promotions';
import { supabase } from '../lib/supabase';

export type ReviewSubmissionInput = {
  targetType: UserReview['targetType'];
  targetId: string;
  name: string;
  city: string;
  rating: number;
  text: string;
  photo?: string;
  orderRef?: string;
};

interface ReviewsValue {
  reviews: UserReview[];
  reviewsFor: (targetType: UserReview['targetType'], targetId: string) => UserReview[];
  addReview: (input: ReviewSubmissionInput) => UserReview;
  removeReview: (id: string) => void;
  setReviewVerified: (id: string, verified: boolean) => void;
  setReviewStatus: (id: string, status: ReviewModerationStatus, staffNote?: string) => void;
  pullReviews: (includeModeration?: boolean) => Promise<UserReview[] | null>;
}

const ReviewsContext = createContext<ReviewsValue | null>(null);

function normalizeReview(raw: Partial<UserReview>): UserReview | null {
  if (!raw || typeof raw.id !== 'string' || typeof raw.targetId !== 'string') return null;
  const status: ReviewModerationStatus =
    raw.status === 'pending' || raw.status === 'approved' || raw.status === 'rejected'
      ? raw.status
      : 'approved';
  return {
    id: raw.id,
    remoteId: typeof raw.remoteId === 'string' ? raw.remoteId : undefined,
    targetType: raw.targetType === 'bird' ? 'bird' : 'product',
    targetId: raw.targetId,
    name: typeof raw.name === 'string' ? raw.name : '',
    city: typeof raw.city === 'string' ? raw.city : '',
    rating: Number(raw.rating) || 5,
    text: typeof raw.text === 'string' ? raw.text : '',
    photo: typeof raw.photo === 'string' ? raw.photo : undefined,
    orderRef: typeof raw.orderRef === 'string' ? raw.orderRef : undefined,
    verified: Boolean(raw.verified),
    status,
    staffNote: typeof raw.staffNote === 'string' ? raw.staffNote : undefined,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
  };
}

function reviewFromRow(row: Record<string, unknown>): UserReview {
  const status: ReviewModerationStatus =
    row.status === 'approved' || row.status === 'rejected' ? row.status : 'pending';
  return {
    id: String(row.id),
    remoteId: String(row.id),
    targetType: row.target_type === 'bird' ? 'bird' : 'product',
    targetId: String(row.target_id ?? ''),
    name: String(row.author_name ?? ''),
    city: String(row.city ?? ''),
    rating: Number(row.rating) || 5,
    text: String(row.body ?? ''),
    photo: typeof row.photo_url === 'string' ? row.photo_url : undefined,
    orderRef: typeof row.order_ref === 'string' ? row.order_ref : undefined,
    verified: Boolean(row.verified_purchase),
    status,
    staffNote: typeof row.staff_note === 'string' ? row.staff_note : undefined,
    createdAt: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
  };
}

export function ReviewsProvider({ children }: { children: ReactNode }) {
  const [reviews, setReviews] = useState<UserReview[]>(() => {
    const stored = driver.read<Partial<UserReview>[]>(STORAGE_KEYS.reviews, []);
    if (!Array.isArray(stored)) return [];
    return stored.map(normalizeReview).filter((item): item is UserReview => Boolean(item));
  });

  useEffect(() => {
    driver.write(STORAGE_KEYS.reviews, reviews);
  }, [reviews]);

  const pullReviews = useCallback(async (includeModeration = false): Promise<UserReview[] | null> => {
    if (!supabase) return null;
    try {
      const base = supabase
        .from('product_reviews')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(300);
      const { data, error } = includeModeration ? await base : await base.eq('status', 'approved');
      if (error || !data) return null;

      const remote = (data as Array<Record<string, unknown>>).map(reviewFromRow);
      setReviews((prev) => {
        const byKey = new Map<string, UserReview>();
        for (const item of prev) {
          byKey.set(item.remoteId ?? item.id, item);
        }
        for (const item of remote) {
          byKey.set(item.id, item);
        }
        return [...byKey.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 200);
      });
      return remote;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    void pullReviews(false);
  }, [pullReviews]);

  const addReview = useCallback((input: ReviewSubmissionInput) => {
    const cleanRef = input.orderRef?.trim().toUpperCase() || undefined;
    const confirmedLocally = cleanRef ? isConfirmedOrderMatch(cleanRef, readOrders()) : false;
    const localId = `review-${Date.now()}`;

    const review: UserReview = {
      id: localId,
      targetType: input.targetType,
      targetId: input.targetId,
      name: input.name.trim(),
      city: input.city.trim(),
      rating: input.rating,
      text: input.text.trim(),
      photo: input.photo,
      orderRef: cleanRef,
      verified: confirmedLocally,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    setReviews((prev) => [review, ...prev].slice(0, 200));
    announceMascotAction('review-submit');

    if (supabase) {
      void supabase
        .rpc('submit_product_review', {
          p_target_type: review.targetType,
          p_target_id: review.targetId,
          p_name: review.name,
          p_city: review.city,
          p_rating: review.rating,
          p_text: review.text,
          p_photo: review.photo ?? null,
          p_order_ref: cleanRef ?? null,
        })
        .then(({ data, error }) => {
          if (error || !data || typeof data !== 'object') return;
          const res = data as { id?: string; verified?: boolean };
          if (typeof res.id === 'string') {
            setReviews((prev) =>
              prev.map((item) =>
                item.id === localId
                  ? {
                      ...item,
                      remoteId: res.id,
                      verified: Boolean(res.verified) || confirmedLocally,
                    }
                  : item,
              ),
            );
          }
        });
    }

    return review;
  }, []);

  const removeReview = useCallback((id: string) => {
    setReviews((prev) => {
      const target = prev.find((item) => item.id === id);
      if (supabase && target?.remoteId) {
        void supabase.from('product_reviews').delete().eq('id', target.remoteId);
      }
      return prev.filter((review) => review.id !== id);
    });
  }, []);

  const setReviewVerified = useCallback((id: string, verified: boolean) => {
    setReviews((prev) => {
      const target = prev.find((item) => item.id === id);
      if (supabase && target?.remoteId) {
        void supabase
          .from('product_reviews')
          .update({ verified_purchase: verified })
          .eq('id', target.remoteId);
      }
      return prev.map((review) => (review.id === id ? { ...review, verified } : review));
    });
  }, []);

  const setReviewStatus = useCallback(
    (id: string, status: ReviewModerationStatus, staffNote?: string) => {
      setReviews((prev) => {
        const target = prev.find((item) => item.id === id);
        if (supabase && target?.remoteId) {
          void supabase
            .from('product_reviews')
            .update({
              status,
              ...(typeof staffNote === 'string' ? { staff_note: staffNote } : {}),
            })
            .eq('id', target.remoteId);
        }
        return prev.map((review) =>
          review.id === id
            ? {
                ...review,
                status,
                ...(typeof staffNote === 'string' ? { staffNote } : {}),
              }
            : review,
        );
      });
    },
    [],
  );

  const value = useMemo<ReviewsValue>(
    () => ({
      reviews,
      reviewsFor: (targetType, targetId) =>
        reviews.filter(
          (review) =>
            review.targetType === targetType &&
            review.targetId === targetId &&
            review.status === 'approved',
        ),
      addReview,
      removeReview,
      setReviewVerified,
      setReviewStatus,
      pullReviews,
    }),
    [reviews, addReview, removeReview, setReviewVerified, setReviewStatus, pullReviews],
  );

  return <ReviewsContext.Provider value={value}>{children}</ReviewsContext.Provider>;
}

export function useReviews(): ReviewsValue {
  const ctx = useContext(ReviewsContext);
  if (!ctx) throw new Error('useReviews must be used inside ReviewsProvider');
  return ctx;
}
