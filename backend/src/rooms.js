import { queryPostgres } from './db/postgres.js';
import { authenticate, requireRole } from './auth.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES = ['available', 'maintenance'];
const SLOTS = ['08:00-10:00', '10:00-12:00', '13:00-15:00', '15:00-17:00'];

const ROOM_SELECT = `
  select r.id, r.name, r.capacity, r.status,
         b.id as building_id, b.name as building_name,
         c.id as campus_id, c.name as campus_name
  from rooms r
  join buildings b on b.id = r.building_id
  join campuses c on c.id = r.campus_id`;

function toRoom(row) {
  return {
    id: row.id,
    name: row.name,
    capacity: row.capacity,
    status: row.status,
    buildingId: row.building_id,
    buildingName: row.building_name,
    campusId: row.campus_id,
    campusName: row.campus_name,
  };
}

function fail(res, status, code, message) {
  return res.status(status).json({ error: { code, message } });
}

function dbError(res, error) {
  console.error('Rooms route error:', error.message);
  if (error.code === '23505') return fail(res, 409, 'ROOM_EXISTS', 'A room with that name already exists in this building.');
  if (error.code === '23503') return fail(res, 422, 'BUILDING_NOT_FOUND', 'The building does not exist.');
  return fail(res, 503, 'DATABASE_UNAVAILABLE', 'The database could not process the request.');
}

async function findRoom(id) {
  const result = await queryPostgres(`${ROOM_SELECT} where r.id = $1`, [id]);
  return result.rows[0] ? toRoom(result.rows[0]) : null;
}

export function registerRoomRoutes(router) {
  router.get('/rooms', authenticate, async (req, res) => {
    const { campus, building, capacity, availability, date, timeSlot } = req.query;
    const where = [];
    const params = [];

    if (campus) {
      if (!UUID_RE.test(campus)) return fail(res, 400, 'INVALID_QUERY', 'campus must be a valid id.');
      params.push(campus); where.push(`c.id = $${params.length}`);
    }
    if (building) {
      if (!UUID_RE.test(building)) return fail(res, 400, 'INVALID_QUERY', 'building must be a valid id.');
      params.push(building); where.push(`b.id = $${params.length}`);
    }
    if (capacity) {
      const min = Number(capacity);
      if (!Number.isInteger(min) || min < 1) return fail(res, 400, 'INVALID_QUERY', 'capacity must be a positive integer.');
      params.push(min); where.push(`r.capacity >= $${params.length}`);
    }
    if (availability) {
      if (!STATUSES.includes(availability)) return fail(res, 400, 'INVALID_QUERY', 'availability must be available or maintenance.');
      params.push(availability); where.push(`r.status = $${params.length}`);
    }
    if (date || timeSlot) {
      if (!date || !timeSlot || !SLOTS.includes(timeSlot)) {
        return fail(res, 400, 'INVALID_QUERY', 'date and a valid timeSlot must be sent together.');
      }
      params.push(date, timeSlot);
      where.push(`not exists (select 1 from reservations x where x.room_id = r.id
        and x.reservation_date = $${params.length - 1} and x.time_slot = $${params.length} and x.status = 'active')`);
    }

    try {
      const sql = `${ROOM_SELECT} ${where.length ? 'where ' + where.join(' and ') : ''} order by c.name, b.name, r.name`;
      const result = await queryPostgres(sql, params);
      return res.json({ data: result.rows.map(toRoom), meta: { count: result.rows.length } });
    } catch (error) {
      return dbError(res, error);
    }
  });

  router.get('/rooms/:id', authenticate, async (req, res) => {
    if (!UUID_RE.test(req.params.id)) return fail(res, 404, 'ROOM_NOT_FOUND', 'Room not found.');
    try {
      const room = await findRoom(req.params.id);
      if (!room) return fail(res, 404, 'ROOM_NOT_FOUND', 'Room not found.');
      return res.json({ data: room, meta: {} });
    } catch (error) {
      return dbError(res, error);
    }
  });

  router.post('/rooms', authenticate, requireRole(['admin', 'administrator']), async (req, res) => {
    const { buildingId, campusId, name, capacity, status = 'available' } = req.body || {};
    if (!buildingId || !UUID_RE.test(buildingId)) return fail(res, 400, 'INVALID_INPUT', 'buildingId is required and must be a valid id.');
    if (typeof name !== 'string' || !name.trim()) return fail(res, 400, 'INVALID_INPUT', 'name is required.');
    if (!Number.isInteger(capacity) || capacity < 1) return fail(res, 422, 'INVALID_CAPACITY', 'capacity must be an integer greater than 0.');
    if (!STATUSES.includes(status)) return fail(res, 422, 'INVALID_STATUS', 'status must be available or maintenance.');

    try {
      const building = await queryPostgres('select campus_id from buildings where id = $1', [buildingId]);
      if (!building.rows[0]) return fail(res, 422, 'BUILDING_NOT_FOUND', 'The building does not exist.');
      if (campusId && campusId !== building.rows[0].campus_id) {
        return fail(res, 422, 'CAMPUS_MISMATCH', 'The building does not belong to that campus.');
      }
      const inserted = await queryPostgres(
        'insert into rooms (building_id, campus_id, name, capacity, status) values ($1, $2, $3, $4, $5) returning id',
        [buildingId, building.rows[0].campus_id, name.trim(), capacity, status],
      );
      return res.status(201).json({ data: await findRoom(inserted.rows[0].id), meta: {} });
    } catch (error) {
      return dbError(res, error);
    }
  });

  router.patch('/rooms/:id', authenticate, requireRole(['admin', 'administrator']), async (req, res) => {
    if (!UUID_RE.test(req.params.id)) return fail(res, 404, 'ROOM_NOT_FOUND', 'Room not found.');
    const { name, capacity, status, buildingId, campusId } = req.body || {};
    const sets = [];
    const params = [];

    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim()) return fail(res, 400, 'INVALID_INPUT', 'name cannot be empty.');
      params.push(name.trim()); sets.push(`name = $${params.length}`);
    }
    if (capacity !== undefined) {
      if (!Number.isInteger(capacity) || capacity < 1) return fail(res, 422, 'INVALID_CAPACITY', 'capacity must be an integer greater than 0.');
      params.push(capacity); sets.push(`capacity = $${params.length}`);
    }
    if (status !== undefined) {
      if (!STATUSES.includes(status)) return fail(res, 422, 'INVALID_STATUS', 'status must be available or maintenance.');
      params.push(status); sets.push(`status = $${params.length}`);
    }
    if (buildingId !== undefined) {
      if (!UUID_RE.test(buildingId)) return fail(res, 400, 'INVALID_INPUT', 'buildingId must be a valid id.');
    }
    if (campusId !== undefined) {
      if (!UUID_RE.test(campusId)) return fail(res, 400, 'INVALID_INPUT', 'campusId must be a valid id.');
    }
    if (!sets.length && buildingId === undefined && campusId === undefined) {
      return fail(res, 400, 'INVALID_INPUT', 'Send at least one field to update.');
    }

    try {
      if (buildingId !== undefined || campusId !== undefined) {
        const existing = await findRoom(req.params.id);
        if (!existing) return fail(res, 404, 'ROOM_NOT_FOUND', 'Room not found.');
        const finalBuildingId = buildingId || existing.buildingId;
        const finalCampusId = campusId || existing.campusId;
        const building = await queryPostgres('select campus_id from buildings where id = $1', [finalBuildingId]);
        if (!building.rows[0]) return fail(res, 422, 'BUILDING_NOT_FOUND', 'The building does not exist.');
        if (building.rows[0].campus_id !== finalCampusId) {
          return fail(res, 422, 'CAMPUS_MISMATCH', 'The building does not belong to that campus.');
        }
        params.push(finalBuildingId); sets.push(`building_id = $${params.length}`);
        params.push(finalCampusId); sets.push(`campus_id = $${params.length}`);
      }
      params.push(req.params.id);
      const updated = await queryPostgres(`update rooms set ${sets.join(', ')} where id = $${params.length} returning id`, params);
      if (!updated.rows[0]) return fail(res, 404, 'ROOM_NOT_FOUND', 'Room not found.');
      return res.json({ data: await findRoom(req.params.id), meta: {} });
    } catch (error) {
      return dbError(res, error);
    }
  });
}
