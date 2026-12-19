import { authenticate, requireRole } from './auth.js';
import { getMongoDatabase } from './db/mongodb.js';
import { queryPostgres } from './db/postgres.js';

function fail(response, status, code, message) {
  return response.status(status).json({ error: { code, message } });
}

export function registerCampusesRoute(router) {
  router.get('/campuses', authenticate, async (_request, response) => {
    try {
      const result = await queryPostgres(
        'select id, name, location from campuses order by name',
      );
      return response.json({ data: result.rows, meta: { count: result.rows.length } });
    } catch (error) {
      console.error('Campuses route error:', error.message);
      return fail(response, 503, 'DATABASE_UNAVAILABLE', 'The database could not process the request.');
    }
  });
}

export function registerAnalyticsRoutes(router) {
  router.get('/analytics/summary', authenticate, async (_request, response) => {
    try {
      const [resourceResult, reservationResult] = await Promise.all([
        queryPostgres('select count(*)::int as count from rooms'),
        queryPostgres("select count(*)::int as count from reservations where status = 'active'"),
      ]);

      const db = await getMongoDatabase();
      const openServiceRequests = await db.collection('service_requests').countDocuments({
        status: { $in: ['open', 'in_progress'] },
      });

      return response.json({
        data: {
          stats: {
            totalResources: resourceResult.rows[0].count,
            activeReservations: reservationResult.rows[0].count,
            openServiceRequests,
            integrationHealth: 'Monitored',
          },
        },
        meta: {},
      });
    } catch (error) {
      console.error('Analytics summary route error:', error.code || error.name, error.message);
      const code = error.code === 'NOT_CONFIGURED' ? 'NOT_CONFIGURED' : 'DATABASE_UNAVAILABLE';
      return fail(response, 503, code, 'One or more databases could not provide dashboard data.');
    }
  });
}

export function registerIntegrationRoutes(router) {
  router.get('/integration/events', authenticate, requireRole(['admin', 'administrator']), async (request, response) => {
    const limit = Number.parseInt(request.query.limit || '20', 10);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      return fail(response, 400, 'INVALID_QUERY', 'limit must be between 1 and 100.');
    }

    try {
      const db = await getMongoDatabase();
      const events = await db.collection('integration_events')
        .find({}, { projection: { _id: 0 } })
        .sort({ receivedAt: -1 })
        .limit(limit)
        .toArray();
      const outbox = await queryPostgres(
        `select event_id, event_type, aggregate_id, status, attempts, last_error, synchronized_at, created_at
         from integration_outbox
         order by created_at desc
         limit $1`,
        [limit],
      );
      const combined = [
        ...outbox.rows.map((event) => ({
          eventId: event.event_id,
          eventType: event.event_type,
          aggregateId: event.aggregate_id,
          status: event.status,
          attempts: event.attempts,
          receivedAt: event.created_at,
        })),
        ...events,
      ].sort((left, right) => new Date(right.receivedAt || 0) - new Date(left.receivedAt || 0))
        .slice(0, limit);
      return response.json({
        data: combined,
        meta: { count: combined.length },
      });
    } catch (error) {
      console.error('Integration events route error:', error.code || error.name, error.message);
      return fail(response, 503, 'DATABASE_UNAVAILABLE', 'The database could not provide integration events.');
    }
  });
}
