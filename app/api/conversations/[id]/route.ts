import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export const runtime = 'nodejs';

export async function DELETE(
  _request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const id = params.id;
    if (!id) {
      return NextResponse.json({ error: 'id is required' }, { status: 400 });
    }
    const db = getDb();

    const { error: msgError } = await db
      .from('messages')
      .delete()
      .eq('conversation_id', id);

    if (msgError) throw msgError;

    const { error: convError } = await db
      .from('conversations')
      .delete()
      .eq('id', id);

    if (convError) throw convError;

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Error deleting conversation:', error);
    return NextResponse.json(
      { error: 'Failed to delete conversation' },
      { status: 500 }
    );
  }
}

