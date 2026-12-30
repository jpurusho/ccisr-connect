-- Admins could write app_users directly, so an admin could make themself super_admin.
-- Admins keep read access; only super admins can add, change or delete users.
-- (The invite and remove API routes use the service role and are unaffected.)
DROP POLICY IF EXISTS app_users_admin_all ON app_users;
DROP POLICY IF EXISTS app_users_admin_select ON app_users;
DROP POLICY IF EXISTS app_users_super_admin_all ON app_users;

CREATE POLICY app_users_admin_select ON app_users
    FOR SELECT
    USING (get_user_role() IN ('super_admin', 'admin'));

CREATE POLICY app_users_super_admin_all ON app_users
    FOR ALL
    USING (get_user_role() = 'super_admin')
    WITH CHECK (get_user_role() = 'super_admin');
