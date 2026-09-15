-- Migration: Add damage and lost book handling

CREATE OR REPLACE FUNCTION return_book_with_condition(
  p_loan_id uuid,
  p_returned_to uuid,
  p_condition text,
  p_resolution text DEFAULT NULL
) RETURNS jsonb AS $$
DECLARE
  v_loan record;
  v_copy record;
  v_fine_amount numeric(10,2) := 0;
  v_fine_reason text := NULL;
  v_loan_status text := 'returned';
  v_copy_status text := 'available';
  v_copy_condition text := 'good';
  v_fine_id uuid := NULL;
BEGIN

  -- 1. Validate condition
  IF p_condition NOT IN (
    'good',
    'minor_damage',
    'major_damage',
    'lost'
  ) THEN
    RAISE EXCEPTION 'Invalid return condition.';
  END IF;

  -- 2. Major damage and lost require a resolution
  IF p_condition IN ('major_damage', 'lost')
     AND (
       p_resolution IS NULL
       OR p_resolution NOT IN ('replace', 'charge')
     ) THEN
    RAISE EXCEPTION
      'Major damage or lost books require a resolution: replace or charge.';
  END IF;

  -- 3. Lock and get the loan
  SELECT *
  INTO v_loan
  FROM loans
  WHERE id = p_loan_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found.';
  END IF;

  IF v_loan.status IN ('returned', 'lost') THEN
    RAISE EXCEPTION 'This loan has already been closed.';
  END IF;

  -- 4. Lock and get the book copy
  SELECT *
  INTO v_copy
  FROM book_copies
  WHERE id = v_loan.book_copy_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Book copy not found.';
  END IF;

  -- 5. Calculate result based on condition and resolution

  IF p_condition = 'good' THEN

    -- Good condition = no fine
    v_fine_amount := 0;
    v_fine_reason := NULL;
    v_loan_status := 'returned';
    v_copy_status := 'available';
    v_copy_condition := 'good';

  ELSIF p_condition = 'minor_damage' THEN

    -- Minor damage = 50% of replacement price
    v_fine_amount :=
      ROUND(v_copy.replacement_price * 0.50, 2);

    v_fine_reason :=
      'Minor damage - 50% of replacement price';

    v_loan_status := 'returned';
    v_copy_status := 'damaged';
    v_copy_condition := 'damaged';

  ELSIF p_condition = 'major_damage' THEN

    v_loan_status := 'returned';
    v_copy_status := 'damaged';
    v_copy_condition := 'damaged';

    IF p_resolution = 'replace' THEN

      -- Replace the book = no monetary fine
      v_fine_amount := 0;
      v_fine_reason :=
        'Major damage - book replacement required';

    ELSIF p_resolution = 'charge' THEN

      -- Charge = 200% of replacement price
      v_fine_amount :=
        ROUND(v_copy.replacement_price * 2.00, 2);

      v_fine_reason :=
        'Major damage - 200% of replacement price';

    END IF;

  ELSIF p_condition = 'lost' THEN

    v_loan_status := 'lost';
    v_copy_status := 'lost';
    v_copy_condition := 'damaged';

    IF p_resolution = 'replace' THEN

      -- Replace the book = no monetary fine
      v_fine_amount := 0;
      v_fine_reason :=
        'Lost book - replacement required';

    ELSIF p_resolution = 'charge' THEN

      -- Charge = 200% of replacement price
      v_fine_amount :=
        ROUND(v_copy.replacement_price * 2.00, 2);

      v_fine_reason :=
        'Lost book - 200% of replacement price';

    END IF;

  END IF;

  -- 6. Close the loan
  UPDATE loans
  SET
    status = v_loan_status,
    returned_at = now(),
    returned_to = p_returned_to
  WHERE id = p_loan_id;

  -- 7. Update the physical book copy
  UPDATE book_copies
  SET
    status = v_copy_status,
    condition = v_copy_condition
  WHERE id = v_loan.book_copy_id;

  -- 8. Create a fine only when there is a monetary charge
  IF v_fine_amount > 0 THEN

    INSERT INTO fines (
      loan_id,
      member_id,
      amount,
      reason,
      status
    )
    VALUES (
      p_loan_id,
      v_loan.member_id,
      v_fine_amount,
      v_fine_reason,
      'pending'
    )
    RETURNING id INTO v_fine_id;

  END IF;

  -- 9. Return transaction result
  RETURN jsonb_build_object(
    'success', true,
    'loan_id', p_loan_id,
    'condition', p_condition,
    'resolution', p_resolution,
    'fine_id', v_fine_id,
    'fine_amount', v_fine_amount,
    'fine_reason', v_fine_reason,
    'loan_status', v_loan_status,
    'copy_status', v_copy_status,
    'replacement_required',
      CASE
        WHEN p_resolution = 'replace'
          AND p_condition IN ('major_damage', 'lost')
        THEN true
        ELSE false
      END
  );

END;
$$ LANGUAGE plpgsql SECURITY INVOKER;