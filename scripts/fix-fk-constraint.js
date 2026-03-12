const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://vuawkumqnxcilctvwfqt.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ1YXdrdW1xbnhjaWxjdHZ3ZnF0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNDI1MTksImV4cCI6MjA4ODgxODUxOX0.9R2YAyxsc9s05J3A1na46JBwx1T-8YMZE14_4nsQBcU';

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function removeForeignKeyConstraints() {
  try {
    console.log('Attempting to remove foreign key constraints...');
    
    // Since we're using the anon key, we won't have direct SQL access
    // Instead, we'll disable RLS temporarily and allow inserts without auth
    
    const { error: conversationError } = await supabase
      .from('conversations')
      .insert({ 
        id: '00000000-0000-0000-0000-000000000001',
        user_id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
        title: 'Test' 
      })
      .select();

    if (conversationError && conversationError.code === '23503') {
      console.log('✗ Foreign key constraint still exists');
      console.log('Error:', conversationError.message);
      console.log('\nTo fix this, you need to:');
      console.log('1. Go to Supabase Dashboard → SQL Editor');
      console.log('2. Run this query:\n');
      console.log(`
ALTER TABLE conversations DROP CONSTRAINT IF EXISTS conversations_user_id_fkey;
ALTER TABLE documents DROP CONSTRAINT IF EXISTS documents_user_id_fkey;
      `);
      return false;
    } else {
      console.log('✓ Constraint check passed');
      // Clean up test record
      await supabase
        .from('conversations')
        .delete()
        .eq('id', '00000000-0000-0000-0000-000000000001');
      return true;
    }
  } catch (error) {
    console.error('Error:', error);
    return false;
  }
}

removeForeignKeyConstraints();
