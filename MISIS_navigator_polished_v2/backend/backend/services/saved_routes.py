import json
import time
from uuid import uuid4

from redis.exceptions import WatchError

from api_errors import ApiError


class SavedRoutes:
    def __init__(self, redis, prefix):
        self.redis = redis
        self.prefix = prefix
        self.order_key = prefix + "routes:time"
        self.count_key = prefix + "routes:counts"

    def key(self, route_id):
        return self.prefix + "route:" + route_id

    def decode(self, row):
        return {**row, "points": json.loads(row["points"]), "created_at": float(row["created_at"])}

    async def get(self, route_id):
        row = await self.redis.hgetall(self.key(route_id))
        if not row:
            raise ApiError(404, "SAVED_ROUTE_NOT_FOUND", "Сохранённый маршрут не найден")
        return self.decode(row)

    async def create(self, data, points):
        route_id = uuid4().hex
        row = {**data.model_dump(), "id": route_id, "created_at": str(time.time()),
               "points": json.dumps(points, ensure_ascii=False)}
        async with self.redis.pipeline(transaction=True) as pipe:
            pipe.hset(self.key(route_id), mapping=row)
            pipe.zadd(self.order_key, {route_id: float(row["created_at"])})
            pipe.hincrby(self.count_key, data.mode, 1)
            await pipe.execute()
        return self.decode(row)

    async def list(self, descending):
        ids = await self.redis.zrange(self.order_key, 0, -1, desc=descending)
        if not ids:
            return []
        async with self.redis.pipeline(transaction=False) as pipe:
            for route_id in ids:
                pipe.hgetall(self.key(route_id))
            rows = await pipe.execute()
        return [self.decode(row) for row in rows if row]

    async def change(self, route_id, name=None):
        key = self.key(route_id)
        for attempt in range(3):
            try:
                async with self.redis.pipeline(transaction=True) as pipe:
                    await pipe.watch(key)
                    row = await pipe.hgetall(key)
                    if not row:
                        raise ApiError(404, "SAVED_ROUTE_NOT_FOUND", "Сохранённый маршрут не найден")
                    pipe.multi()
                    if name is None:
                        pipe.delete(key)
                        pipe.zrem(self.order_key, route_id)
                        pipe.hincrby(self.count_key, row["mode"], -1)
                    else:
                        pipe.hset(key, "name", name)
                        row["name"] = name
                    await pipe.execute()
                    return self.decode(row)
            except WatchError:
                continue
        raise ApiError(409, "REDIS_CONFLICT", "Маршрут изменился. Повторите действие")

    async def stats(self):
        values = await self.redis.hgetall(self.count_key)
        counts = {mode: int(values.get(mode, 0)) for mode in ["stairs", "elevator"]}
        return {"total": sum(counts.values()), "by_mode": counts}
