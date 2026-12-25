-- Select the database used by the live app before running this file.
-- Run all statements in order. No user accounts are created or changed.
-- Re-running fills missing demo rows and extends the future schedule.
-- Existing venue details, bookings and slot states are preserved.
-- Run during a quiet window if an administrator is editing these schedules.

START TRANSACTION;

INSERT INTO `Sport` (`id`, `name`)
VALUES
    ('playslotdemosportfootball', 'Football'),
    ('playslotdemosportbadminton', 'Badminton'),
    ('playslotdemosportcricket', 'Cricket'),
    ('playslotdemosporttennis', 'Tennis'),
    ('playslotdemosportbasketball', 'Basketball'),
    ('playslotdemosportpickleball', 'Pickleball'),
    ('playslotdemosportvolleyball', 'Volleyball')
ON DUPLICATE KEY UPDATE `id` = `Sport`.`id`;

INSERT INTO `Venue`
    (`id`, `name`, `sportId`, `location`, `address`, `description`,
     `rate`, `timezone`, `active`, `createdAt`, `updatedAt`)
SELECT demo.id, demo.name, sport.id, demo.location, demo.address, demo.description,
       demo.rate, 'Asia/Kolkata', TRUE, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)
FROM (
    SELECT 'playslotdemovenue001' AS id, 'The Green Arena' AS name, 'Football' AS sport, 'Koramangala' AS location, '14 Sports Club Road, Koramangala, Bengaluru' AS address, 'Floodlit five-a-side turf with room beside the pitch for your team.' AS description, 1200 AS rate
    UNION ALL SELECT 'playslotdemovenue002', 'Smash House', 'Badminton', 'Indiranagar', '17 Sports Club Road, Indiranagar, Bengaluru', 'Indoor badminton courts with cushioned flooring and bright lighting.', 650
    UNION ALL SELECT 'playslotdemovenue003', 'Boundary Cricket Club', 'Cricket', 'HSR Layout', '20 Sports Club Road, HSR Layout, Bengaluru', 'Full-length cricket nets with a separate area to warm up.', 900
    UNION ALL SELECT 'playslotdemovenue004', 'Baseline Tennis Club', 'Tennis', 'Whitefield', '23 Sports Club Road, Whitefield, Bengaluru', 'Outdoor hard court with a shaded bench and room behind each baseline.', 1100
    UNION ALL SELECT 'playslotdemovenue005', 'The Hardwood', 'Basketball', 'Jayanagar', '26 Sports Club Road, Jayanagar, Bengaluru', 'Indoor maple court for pickup games, practice and drills.', 950
    UNION ALL SELECT 'playslotdemovenue006', 'Dink District', 'Pickleball', 'Indiranagar', '29 Sports Club Road, Indiranagar, Bengaluru', 'Dedicated outdoor pickleball court with seating beside the baseline.', 800
    UNION ALL SELECT 'playslotdemovenue007', 'Southside Turf', 'Football', 'JP Nagar', '32 Sports Club Road, JP Nagar, Bengaluru', 'Neighbourhood turf for small-sided football with perimeter netting.', 1350
    UNION ALL SELECT 'playslotdemovenue008', 'Rally Point', 'Badminton', 'Whitefield', '35 Sports Club Road, Whitefield, Bengaluru', 'Indoor courts for singles or doubles with clear overhead lighting.', 550
    UNION ALL SELECT 'playslotdemovenue009', 'Off Stump Academy', 'Cricket', 'Sarjapur', '38 Sports Club Road, Sarjapur, Bengaluru', 'Covered cricket practice lanes with space for a longer run-up.', 1000
    UNION ALL SELECT 'playslotdemovenue010', 'Open Court Tennis', 'Tennis', 'Koramangala', '41 Sports Club Road, Koramangala, Bengaluru', 'Outdoor tennis court with generous space beyond both baselines.', 1250
    UNION ALL SELECT 'playslotdemovenue011', 'Hoop Yard', 'Basketball', 'HSR Layout', '44 Sports Club Road, HSR Layout, Bengaluru', 'Indoor basketball court for shooting practice and full-court games.', 850
    UNION ALL SELECT 'playslotdemovenue012', 'Eastside Pickleball', 'Pickleball', 'Marathahalli', '47 Sports Club Road, Marathahalli, Bengaluru', 'Outdoor pickleball court with evening lighting and generous run-off space.', 750
) AS demo
JOIN `Sport` AS sport ON sport.name = demo.sport
ON DUPLICATE KEY UPDATE `id` = `Venue`.`id`;

-- Use the venue's actual sport to choose the matching bundled image.
INSERT INTO `VenueImage` (`id`, `venueId`, `url`, `position`)
SELECT CONCAT('playslotdemoimage', RIGHT(venue.id, 3)),
       venue.id, CONCAT('/images/', LOWER(sport.name), '.jpg'), 0
FROM `Venue` AS venue
JOIN `Sport` AS sport ON sport.id = venue.sportId
WHERE venue.id IN ('playslotdemovenue001', 'playslotdemovenue002', 'playslotdemovenue003', 'playslotdemovenue004', 'playslotdemovenue005', 'playslotdemovenue006', 'playslotdemovenue007', 'playslotdemovenue008', 'playslotdemovenue009', 'playslotdemovenue010', 'playslotdemovenue011', 'playslotdemovenue012')
  AND sport.name IN ('Football', 'Badminton', 'Cricket', 'Tennis', 'Basketball', 'Pickleball')
ON DUPLICATE KEY UPDATE `id` = `VenueImage`.`id`;

INSERT INTO `Amenity` (`id`, `name`)
VALUES ('playslotdemoamenityparking', 'Parking'),
       ('playslotdemoamenitywater', 'Drinking water')
ON DUPLICATE KEY UPDATE `id` = `Amenity`.`id`;

INSERT INTO `VenueAmenity` (`venueId`, `amenityId`)
SELECT venue.id, amenity.id
FROM `Venue` AS venue
CROSS JOIN `Amenity` AS amenity
WHERE venue.id IN ('playslotdemovenue001', 'playslotdemovenue002', 'playslotdemovenue003', 'playslotdemovenue004', 'playslotdemovenue005', 'playslotdemovenue006', 'playslotdemovenue007', 'playslotdemovenue008', 'playslotdemovenue009', 'playslotdemovenue010', 'playslotdemovenue011', 'playslotdemovenue012')
  AND amenity.name IN ('Parking', 'Drinking water')
ON DUPLICATE KEY UPDATE `venueId` = `VenueAmenity`.`venueId`;

-- Add a 07:00–22:00 schedule to demo venues without any operating hours.
INSERT INTO `VenueOperatingHours` (`venueId`, `weekday`, `opens`, `closes`)
SELECT venue.id, days.day_number, 420, 1320
FROM `Venue` AS venue
CROSS JOIN (
    SELECT 1 AS day_number UNION ALL SELECT 2 UNION ALL SELECT 3
    UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7
) AS days
WHERE venue.id IN ('playslotdemovenue001', 'playslotdemovenue002', 'playslotdemovenue003', 'playslotdemovenue004', 'playslotdemovenue005', 'playslotdemovenue006', 'playslotdemovenue007', 'playslotdemovenue008', 'playslotdemovenue009', 'playslotdemovenue010', 'playslotdemovenue011', 'playslotdemovenue012')
  AND NOT EXISTS (
      SELECT 1 FROM `VenueOperatingHours` AS hours WHERE hours.venueId = venue.id
  );

-- Four one-hour slots per day for the next seven local dates, starting tomorrow.
-- Minutes are converted from Asia/Kolkata time to UTC before storage.
INSERT INTO `BookingSlot`
    (`id`, `venueId`, `startAt`, `endAt`, `blocked`, `createdAt`, `updatedAt`)
SELECT CONCAT('playslotdemoslot', RIGHT(candidate.venueId, 3),
              DATE_FORMAT(candidate.startAt, '%Y%m%d%H%i')),
       candidate.venueId, candidate.startAt, DATE_ADD(candidate.startAt, INTERVAL 1 HOUR),
       FALSE, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)
FROM (
    SELECT venue.id AS venueId,
           DATE_ADD(TIMESTAMP(calendar.local_day), INTERVAL (times.local_minute - 330) MINUTE) AS startAt
    FROM `Venue` AS venue
    CROSS JOIN (
        SELECT DATE_ADD(DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 330 MINUTE)),
                        INTERVAL days.day_number DAY) AS local_day
        FROM (
            SELECT 1 AS day_number UNION ALL SELECT 2 UNION ALL SELECT 3
            UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7
        ) AS days
    ) AS calendar
    CROSS JOIN (
        SELECT 960 AS local_minute UNION ALL SELECT 1020
        UNION ALL SELECT 1080 UNION ALL SELECT 1140
    ) AS times
    JOIN `VenueOperatingHours` AS hours
      ON hours.venueId = venue.id AND hours.weekday = WEEKDAY(calendar.local_day) + 1
    WHERE venue.id IN ('playslotdemovenue001', 'playslotdemovenue002', 'playslotdemovenue003', 'playslotdemovenue004', 'playslotdemovenue005', 'playslotdemovenue006', 'playslotdemovenue007', 'playslotdemovenue008', 'playslotdemovenue009', 'playslotdemovenue010', 'playslotdemovenue011', 'playslotdemovenue012')
      AND venue.active = TRUE
      AND venue.timezone = 'Asia/Kolkata'
      AND times.local_minute >= hours.opens
      AND times.local_minute + 60 <= hours.closes
) AS candidate
WHERE NOT EXISTS (
    SELECT 1 FROM `BookingSlot` AS slot
    WHERE slot.venueId = candidate.venueId
      AND slot.startAt < DATE_ADD(candidate.startAt, INTERVAL 1 HOUR)
      AND slot.endAt > candidate.startAt
);

COMMIT;

SELECT venue.name, sport.name AS sport, venue.rate,
       COUNT(slot.id) AS future_slots
FROM `Venue` AS venue
JOIN `Sport` AS sport ON sport.id = venue.sportId
LEFT JOIN `BookingSlot` AS slot ON slot.venueId = venue.id AND slot.startAt > UTC_TIMESTAMP()
WHERE venue.id IN ('playslotdemovenue001', 'playslotdemovenue002', 'playslotdemovenue003', 'playslotdemovenue004', 'playslotdemovenue005', 'playslotdemovenue006', 'playslotdemovenue007', 'playslotdemovenue008', 'playslotdemovenue009', 'playslotdemovenue010', 'playslotdemovenue011', 'playslotdemovenue012')
GROUP BY venue.id, venue.name, sport.name, venue.rate
ORDER BY venue.name;
