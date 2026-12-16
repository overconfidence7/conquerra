-- QA session 1b (G3): errors from players' browsers. The error itself goes only to the Worker's log; D1 keeps only
-- the counters that cap them (5 a page a minute, 50 an account a day). Old buckets are cleared as it goes.
CREATE TABLE oops_hits (
  -- 'page:<account>:<page id>' (by the minute) or 'day:<account>' (by the day).
  key TEXT NOT NULL,
  bucket INTEGER NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (key, bucket)
);
