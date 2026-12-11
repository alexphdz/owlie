-- Ten resolved incidents. Embeddings are filled by the `embed` function ({"backfill":true}).
insert into public.incidents (id, alert, status, real_cause, fix, created_at) values
(1, $$[02:41:10] ERROR checkout-api: timeout after 30000ms calling payments-service
[02:41:11] ERROR checkout-api: connection pool exhausted (50/50)
[02:41:19] WARN  payments-service: slow query 26100ms SELECT * FROM orders WHERE customer_email = $1
[02:41:30] ERROR checkout-api: 502 rate 29% (threshold 5%)$$,
 'resolved',
 'Query on orders filtered by customer_email had no index after the column was added in release 4.2. Full table scans held connections for 25s+ and exhausted the pool.',
 'Created index orders(customer_email). Added a 5s statement_timeout on the payments-service pool. Error rate recovered within 2 minutes.',
 now() - interval '41 days'),

(2, $$[04:03:55] ERROR payments-service: upstream stripe.com returned 503 Service Unavailable (x12)
[04:03:56] ERROR payments-service: circuit breaker OPEN for provider=stripe
[04:04:10] WARN  checkout-api: payment confirmation failures 41% in last 5m$$,
 'resolved',
 'Payment provider outage. Stripe status page confirmed a partial API outage for 38 minutes.',
 'No code change. Enabled the queued-retry path so payments were retried once the provider recovered. Added a status-page check to the on-call runbook.',
 now() - interval '35 days'),

(3, $$[01:17:02] CRIT  db-primary: disk usage 98% on /var/lib/postgresql
[01:17:05] ERROR api: could not extend file "base/16384/2619": No space left on device
[01:17:20] ERROR api: 500 rate 62% (threshold 5%)$$,
 'resolved',
 'WAL archiving to S3 had been failing silently for 6 days, so WAL segments accumulated on the primary until the disk filled.',
 'Fixed the expired IAM credential used by the archiver, archived the backlog, and added an alert on pg_stat_archiver.failed_count.',
 now() - interval '30 days'),

(4, $$[23:48:31] WARN  worker-3: memory usage 94% (3.8GB/4GB)
[23:48:44] ERROR worker-3: process killed, OOMKilled=true, exit code 137
[23:48:45] WARN  queue: job backlog growing, 1,240 pending (normal < 50)$$,
 'resolved',
 'A report-export job loaded an entire 2M-row table into memory. A customer with unusually large data triggered the OOM.',
 'Switched the export to cursor-based streaming in batches of 5,000 rows. Set a per-job memory limit so one job cannot take down the worker.',
 now() - interval '27 days'),

(5, $$[00:00:12] ERROR nginx: SSL_do_handshake() failed (SSL: error:0A000086:SSL routines::certificate verify failed)
[00:00:12] ERROR mobile-api: client TLS errors 100% since 00:00:00
[00:00:30] WARN  uptime-monitor: api.example.com certificate expired$$,
 'resolved',
 'The wildcard TLS certificate expired at midnight. Auto-renewal had been disabled during a DNS migration two months earlier and never re-enabled.',
 'Issued a new certificate manually, re-enabled certbot renewal, and added an alert 14 days before expiry.',
 now() - interval '22 days'),

(6, $$[14:22:08] WARN  redis-cache: used_memory 100% of maxmemory, evicted_keys +18,000/min
[14:22:15] WARN  api: cache hit ratio dropped to 12% (normal 94%)
[14:22:40] ERROR api: p99 latency 4,800ms (threshold 800ms)$$,
 'resolved',
 'A new feature cached per-user search results with no TTL. Redis filled up and started evicting hot session keys, pushing all reads to Postgres.',
 'Added a 10-minute TTL to the search cache and raised maxmemory. Set allkeys-lru so evictions prefer cold keys.',
 now() - interval '19 days'),

(7, $$[09:15:44] ERROR notifications: getaddrinfo ENOTFOUND smtp.sendgrid.net
[09:15:44] ERROR notifications: getaddrinfo ENOTFOUND api.twilio.com
[09:15:50] WARN  notifications: 0 messages delivered in last 5m (normal ~400)$$,
 'resolved',
 'Internal DNS resolver (CoreDNS) ran out of memory and stopped answering. All outbound hostname lookups failed cluster-wide.',
 'Restarted CoreDNS and raised its memory limit. Added a second replica and a DNS resolution probe to the health checks.',
 now() - interval '15 days'),

(8, $$[16:02:11] INFO  deploy: release 5.7.0 rolled out to api (3/3 pods)
[16:02:30] ERROR api: column "users.plan_tier" does not exist
[16:02:31] ERROR api: 500 rate 100% on /account endpoints$$,
 'resolved',
 'Release 5.7.0 shipped code that read a column added by a migration that had not run yet. The migration job was skipped because the CI step timed out.',
 'Rolled back to 5.6.2, ran the migration, redeployed. Made the deploy pipeline fail hard if the migration step does not complete.',
 now() - interval '12 days'),

(9, $$[11:40:03] ERROR geocoding: HTTP 429 Too Many Requests from maps.googleapis.com (x340)
[11:40:05] WARN  geocoding: retry storm detected, 2,100 req/min to provider
[11:40:20] ERROR orders: address validation failing 78%$$,
 'resolved',
 'A retry loop without backoff hammered the geocoding API after a brief 429, which made the provider rate-limit us harder.',
 'Added exponential backoff with jitter and a 60 req/s client-side limit. Cached geocoding results for 24h.',
 now() - interval '8 days'),

(10, $$[03:00:02] INFO  cron: nightly-aggregation started
[03:00:03] INFO  cron: nightly-aggregation started
[03:02:40] ERROR db: deadlock detected, process 4471 waits for ShareLock on transaction 99812
[03:02:41] ERROR reports: nightly-aggregation failed, 0 rows written$$,
 'resolved',
 'Two cron schedulers were running after a cluster migration, so the nightly aggregation started twice and the two runs deadlocked on the same tables.',
 'Removed the duplicate scheduler and added a Postgres advisory lock at the start of the job so only one instance can run.',
 now() - interval '4 days');

select setval(pg_get_serial_sequence('public.incidents', 'id'), 10, true);
