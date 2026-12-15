-- Cho phép nhiều loại cảm xúc trên bài viết diễn đàn (mỗi người dùng tối đa một cảm xúc cho một bài).
ALTER TABLE forum_reactions DROP CONSTRAINT IF EXISTS forum_reactions_reaction_type_check;
ALTER TABLE forum_reactions
  ADD CONSTRAINT forum_reactions_reaction_type_check
  CHECK (reaction_type IN ('like', 'love', 'haha', 'wow', 'sad', 'angry'));
