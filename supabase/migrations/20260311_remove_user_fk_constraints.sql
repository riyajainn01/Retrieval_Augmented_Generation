/*
  # Remove Foreign Key Constraints on user_id

  This migration removes the foreign key constraints that reference auth.users
  for development/testing purposes. This allows the app to work with hardcoded
  test user IDs without requiring actual Supabase auth users to exist.

  For production, implement proper Supabase Authentication.
*/

-- Drop the foreign key constraint on conversations
ALTER TABLE conversations
DROP CONSTRAINT IF EXISTS conversations_user_id_fkey;

-- Drop the foreign key constraint on documents  
ALTER TABLE documents
DROP CONSTRAINT IF EXISTS documents_user_id_fkey;

-- Note: The user_id columns remain but are no longer constrained to auth.users
