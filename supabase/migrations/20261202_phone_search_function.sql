-- Function to search members by name or phone (strips formatting from phone)
CREATE OR REPLACE FUNCTION search_members_by_name_or_phone(
  search_query text,
  digits_only text,
  result_limit int DEFAULT 5
)
RETURNS TABLE (
  id uuid,
  full_name text,
  cell_phone text,
  family_id uuid
) AS $$
BEGIN
  RETURN QUERY
  SELECT m.id, m.full_name, m.cell_phone, m.family_id
  FROM members m
  WHERE m.is_active = true
    AND (
      m.full_name ILIKE '%' || search_query || '%'
      OR regexp_replace(m.cell_phone, '[^0-9]', '', 'g') ILIKE '%' || digits_only || '%'
    )
  LIMIT result_limit;
END;
$$ LANGUAGE plpgsql STABLE;
