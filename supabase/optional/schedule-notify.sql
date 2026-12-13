-- Optional. Requires pg_cron, pg_net and the two Vault entries in the README.
-- The secret is scoped to notification dispatch. Never use a service role key here.
select cron.schedule('mn-notifications', '* * * * *', $job$
  select net.http_post(
    url := rtrim((select decrypted_secret from vault.decrypted_secrets where name='mn_project_url'),'/') || '/functions/v1/notify',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='mn_push_cron')
    ), body := '{}'::jsonb, timeout_milliseconds := 55000
  ) where exists (select from mn_private.push_devices);
$job$);
