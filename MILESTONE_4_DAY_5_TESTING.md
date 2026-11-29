# EventSphere - Milestone 4 Day 5 Testing

## 1. Dashboard
- [ ] Total events matches database
- [ ] Total registered attendees matches database
- [ ] Completed and upcoming event counts are correct
- [ ] Budget and expense totals are correct
- [ ] Date filters update dashboard values
- [ ] Charts display real database data

## 2. Reports
- [ ] Event performance report loads
- [ ] Attendee registration report loads
- [ ] Event-wise budget report loads
- [ ] Vendor performance report loads
- [ ] Event and date filters work
- [ ] CSV export downloads successfully
- [ ] PDF export downloads successfully
- [ ] Exported data matches displayed data

## 3. Resource Optimization
- [ ] Resource availability is correct
- [ ] Resource utilization is correct
- [ ] Unused resources are identified
- [ ] Venue conflicts are detected
- [ ] Resource conflicts are detected
- [ ] Recommendations are relevant
- [ ] Multiple overlapping events are tested

## 4. Attendance Forecasting
- [ ] Historical event count is correct
- [ ] Historical attendance is correct
- [ ] Average attendance is correct
- [ ] Upcoming event forecasts load
- [ ] Month filters work
- [ ] Venue capacity warnings are correct
- [ ] No-history state is handled

## 5. Security
- [ ] Unauthenticated users cannot access protected APIs
- [ ] Attendees cannot access organizer-only analytics
- [ ] Organizers can access permitted analytics
- [ ] Admin can access permitted analytics
- [ ] Invalid IDs return safe errors
- [ ] No sensitive data is exposed in API errors

## 6. Reliability
- [ ] Empty database does not crash the application
- [ ] Missing optional fields are handled
- [ ] Invalid event dates are handled
- [ ] Cancelled events are excluded where appropriate
- [ ] Completed events are classified correctly
- [ ] API failure displays a useful frontend message

## 7. Performance
- [ ] Test with 10,000+ attendee records
- [ ] Check API response time
- [ ] Check frontend loading time
- [ ] Check browser console for errors
- [ ] Check backend terminal for exceptions

## 8. Usability
- [ ] Pages work at desktop width
- [ ] Pages work at tablet width
- [ ] Pages work at mobile width
- [ ] Loading states are visible
- [ ] Empty states are understandable
- [ ] Filters and buttons are usable

## 9. Automated diagnostics in the System Testing page

Use **Run Full Diagnostics** to execute the backend suite and current-page browser checks.

The backend suite runs read-only checks for:
- MongoDB connectivity and dashboard collection availability
- Dashboard event/date metrics and report date filtering
- Report source collections
- Resource availability, utilization, conflict and recommendation calculations
- Attendance forecasting for 3-month and 6-month windows
- Authentication dependencies on protected analytics/admin routes and JWT configuration
- Event record tolerance and cancelled/completed event classification
- Repeated database response measurements
- A 10,000-record synthetic attendee processing test in memory
- Core API route registration

The browser portion checks the viewport meta tag, loaded responsive breakpoints, accessible names for buttons on the System Testing page, and the main landmark.

**Safety and accuracy notes**
- The suite does not create, update, or delete application business records.
- The 10,000-attendee test uses synthetic in-memory records. It is not a concurrent-user test and does not insert 10,000 records into MongoDB.
- Real event creation/registration/QR check-in/vendor approval flows, CSV/PDF export file contents, and visual checks on physical desktop/tablet/mobile devices still require controlled end-to-end or manual verification. They are not marked as automated passes.
- The testing endpoint requires an authenticated Admin or Organizer account.