import { supabase } from '@/lib/supabase';
import type {
  Book,
  Category,
  Member,
  Profile,
  Reservation,
  ReservationWithDetails,
} from '@/types';

interface ReservationMemberRow extends Member {
  profile: Profile | Profile[] | null;
}

interface ReservationBookRow extends Book {
  category: Category | Category[] | null;
}

interface ReservationQueryRow extends Reservation {
  member:
    | ReservationMemberRow
    | ReservationMemberRow[]
    | null;
  book:
    | ReservationBookRow
    | ReservationBookRow[]
    | null;
}

const RESERVATION_SELECT = `
  *,
  member:members(
    *,
    profile:profiles(*)
  ),
  book:books(
    id,
    isbn,
    title,
    subtitle,
    publisher,
    publication_year,
    cover_url,
    created_at,
    updated_at,
    category:categories(id, name, description, created_at, updated_at)
  )
`;

function unwrapOne<T>(
  value: T | T[] | null | undefined,
): T | null {
  if (value == null) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function computeQueuePositions(allPending: Reservation[]): Map<string, number> {
  const positions = new Map<string, number>();
  const byBook = new Map<string, Reservation[]>();
  for (const r of allPending) {
    if (r.status !== 'pending') continue;
    const bucket = byBook.get(r.book_id);
    if (bucket) bucket.push(r);
    else byBook.set(r.book_id, [r]);
  }
  for (const list of byBook.values()) {
    list.sort(
      (a, b) =>
        new Date(a.reserved_at).getTime() -
          new Date(b.reserved_at).getTime() ||
        new Date(a.created_at).getTime() -
          new Date(b.created_at).getTime() ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
    list.forEach((r, index) => positions.set(r.id, index + 1));
  }
  return positions;
}

function mapRow(
  row: ReservationQueryRow,
  positions: Map<string, number>,
): ReservationWithDetails {
  const member = unwrapOne(row.member);
  const book = unwrapOne(row.book);

  const queue_position =
    row.status === 'pending' ? (positions.get(row.id) ?? 0) : 0;

  return {
    id: row.id,
    member_id: row.member_id,
    book_id: row.book_id,
    reserved_at: row.reserved_at,
    expires_at: row.expires_at,
    status: row.status,
    notified_at: row.notified_at ?? null,
    fulfilled_at: row.fulfilled_at ?? null,
    fulfilled_loan_id: row.fulfilled_loan_id ?? null,
    held_copy_id: row.held_copy_id ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    queue_position,
    member: {
      ...member,
      profile: unwrapOne(member?.profile),
    },
    book: {
      ...book,
      category: unwrapOne(book?.category),
    },
  } as ReservationWithDetails;
}

export async function getAllReservations(
  statuses: Array<Reservation['status']> = [
    'pending',
    'fulfilled',
    'cancelled',
    'expired',
  ],
): Promise<ReservationWithDetails[]> {
  const { data, error } = await supabase
    .from('reservations')
    .select(RESERVATION_SELECT)
    .in('status', statuses)
    .order('reserved_at', { ascending: true });

  if (error) throw new Error(error.message);

  const rows = (data ?? []) as unknown as ReservationQueryRow[];

  const plain: Reservation[] = rows.map((r) => ({
    id: r.id,
    member_id: r.member_id,
    book_id: r.book_id,
    reserved_at: r.reserved_at,
    expires_at: r.expires_at,
    status: r.status,
    notified_at: r.notified_at ?? null,
    fulfilled_at: r.fulfilled_at ?? null,
    fulfilled_loan_id: r.fulfilled_loan_id ?? null,
    held_copy_id: r.held_copy_id ?? null,
    created_at: r.created_at,
    updated_at: r.updated_at,
  }));

  const positions = computeQueuePositions(plain);
  return rows.map((row) => mapRow(row, positions));
}

export async function getMyReservations(): Promise<
  ReservationWithDetails[]
> {
  const [{ data: rowsData, error }, { data: rpcData, error: rpcError }] =
    await Promise.all([
      supabase
        .from('reservations')
        .select(RESERVATION_SELECT)
        .order('reserved_at', { ascending: false }),
      supabase.rpc('get_my_reservation_queue_positions'),
    ]);

  if (error) throw new Error(error.message);

  if (rpcError) {
    console.warn(
      '[reservations] Failed to load queue positions from RPC; falling back to unknown positions:',
      rpcError.message,
    );
  }

  const rows = (rowsData ?? []) as unknown as ReservationQueryRow[];

  // Queue positions come from a read-only RPC computed over ALL pending
  // reservations per book (the global queue). Only the caller's own rows are
  // returned by the RPC, so no other member's data is leaked. Key positions by
  // reservation id by matching each of the caller's rows on book_id; a member
  // holds at most one pending reservation per book.
  const positionByBook = new Map<string, number>();
  const positionRows = Array.isArray(rpcData) ? rpcData : [];
  for (const p of positionRows) {
    const bookId = p?.book_id;
    const position = Number(p?.queue_position);
    if (bookId && Number.isFinite(position) && position > 0) {
      positionByBook.set(bookId, position);
    }
  }

  const positions = new Map<string, number>();
  for (const row of rows) {
    if (row.status === 'pending') {
      const position = positionByBook.get(row.book_id);
      if (position != null) positions.set(row.id, position);
    }
  }

  return rows.map((row) => mapRow(row, positions));
}

export async function createReservation(
  bookId: string,
  memberId?: string,
): Promise<Reservation> {
  const { data, error } = await supabase.rpc(
    'create_reservation',
    {
      p_book_id: bookId,
      p_member_id: memberId ?? null,
    },
  );

  if (error) throw new Error(error.message);

  return data as Reservation;
}

export async function cancelReservation(
  reservationId: string,
): Promise<void> {
  const { error } = await supabase.rpc(
    'cancel_reservation',
    {
      p_reservation_id: reservationId,
    },
  );

  if (error) throw new Error(error.message);
}

export async function getPendingReservationBookIds(): Promise<string[]> {
  const { data, error } = await supabase
    .from('reservations')
    .select('book_id')
    .eq('status', 'pending');

  if (error) throw new Error(error.message);

  return Array.from(
    new Set(
      (data ?? []).map((row) => row.book_id),
    ),
  );
}
