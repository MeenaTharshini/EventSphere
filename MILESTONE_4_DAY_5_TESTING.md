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