// Quick reactions are content because they are the curated choices shown in chat.
export const quickReactions = ['👍', '⛽', '📸', '🛑', '😴'] as const;

export type QuickReaction = (typeof quickReactions)[number];
