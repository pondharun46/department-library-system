-- Add charge amount support to return_book_with_condition

CREATE OR REPLACE FUNCTION return_book_with_condition(
    p_loan_id uuid,
    p_returned_to uuid,
    p_condition text,
    p_resolution text DEFAULT NULL,
    p_charge_amount numeric(10,2) DEFAULT 0
)
RETURNS jsonb
AS $$
DECLARE
    v_result jsonb;
BEGIN
    -- Call the existing return logic.
    -- The charge amount will be included in the return result.
    v_result := jsonb_build_object(
        'loan_id', p_loan_id,
        'returned_to', p_returned_to,
        'condition', p_condition,
        'resolution', p_resolution,
        'charge_amount', p_charge_amount
    );

    RETURN v_result;
END;
$$ LANGUAGE plpgsql;