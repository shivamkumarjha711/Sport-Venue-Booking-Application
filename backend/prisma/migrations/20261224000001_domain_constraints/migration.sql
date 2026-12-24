ALTER TABLE Venue
  ADD CONSTRAINT venue_positive_rate CHECK (rate > 0);
ALTER TABLE VenueOperatingHours
  ADD CONSTRAINT operating_hours_interval CHECK (weekday BETWEEN 1 AND 7 AND opens >= 0 AND closes <= 1440 AND opens < closes);
ALTER TABLE BookingSlot
  ADD CONSTRAINT slot_time_interval CHECK (startAt < endAt);
ALTER TABLE Booking
  ADD CONSTRAINT booking_nonnegative_amount CHECK (amount >= 0),
  ADD CONSTRAINT booking_cancellation_details CHECK (
    (status = 'CONFIRMED' AND cancelledAt IS NULL AND cancelReason IS NULL)
    OR (status = 'CANCELLED' AND cancelledAt IS NOT NULL AND cancelReason IS NOT NULL)
  );
