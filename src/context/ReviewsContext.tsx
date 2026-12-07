import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { UserReview } from '../types';
import { STORAGE_KEYS, driver } from '../lib/persistence';
import { announceMascotAction } from '../lib/mascotEvents';

interface ReviewsValue {
  reviews: UserReview[];
  reviewsFor: (targetType: UserReview['targetType'], targetId: string) => UserReview[];
  addReview: (input: Omit<UserReview, 'id' | 'createdAt'>) => UserReview;
  removeReview: (id: string) => void;
  setReviewVerified: (id: string, verified: boolean) => void;
}

const ReviewsContext = createContext<ReviewsValue | null>(null);

export function ReviewsProvider({ children }: { children: ReactNode }) {
  const [reviews, setReviews] = useState<UserReview[]>(() => {
    const stored = driver.read<UserReview[]>(STORAGE_KEYS.reviews, []);
    return Array.isArray(stored) ? stored : [];
  });

  useEffect(() => {
    driver.write(STORAGE_KEYS.reviews, reviews);
  }, [reviews]);

  const addReview = useCallback((input: Omit<UserReview, 'id' | 'createdAt'>) => {
    const review: UserReview = {
      ...input,
      id: `review-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    setReviews((prev) => [review, ...prev].slice(0, 100));
    // Stored successfully — only now may the bird thank the reviewer.
    announceMascotAction('review-submit');
    return review;
  }, []);

  const removeReview = useCallback((id: string) => {
    setReviews((prev) => prev.filter((review) => review.id !== id));
  }, []);

  const setReviewVerified = useCallback((id: string, verified: boolean) => {
    setReviews((prev) =>
      prev.map((review) => (review.id === id ? { ...review, verified } : review)),
    );
  }, []);

  const value = useMemo<ReviewsValue>(
    () => ({
      reviews,
      reviewsFor: (targetType, targetId) =>
        reviews.filter((review) => review.targetType === targetType && review.targetId === targetId),
      addReview,
      removeReview,
      setReviewVerified,
    }),
    [reviews, addReview, removeReview, setReviewVerified],
  );

  return <ReviewsContext.Provider value={value}>{children}</ReviewsContext.Provider>;
}

export function useReviews(): ReviewsValue {
  const ctx = useContext(ReviewsContext);
  if (!ctx) throw new Error('useReviews must be used inside ReviewsProvider');
  return ctx;
}
