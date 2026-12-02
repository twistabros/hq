-- generated from src/data/seed.ts · demo data; real events arrive from Google Calendar
insert into staff (id, name, phone, suburb, km_to_warehouse, min_to_warehouse, roles, since, licence, usual_days, notes, active, trial, reliability) values
  ('sp', 'Sam Petrou', '0400 000 112', 'Werribee', 6, 11, array['lead','tows','fryer','register']::text[], '2022-03', 'Full · tow-rated vehicles OK', 'Thu – Sun, not Mon', 'Best lead for school fetes. Prefers Werribee Big.', true, false, 98),
  ('tm', 'Tom Marsh', '0400 000 208', 'Altona', 14, 19, array['lead','tows']::text[], '2021-09', 'Full · tow-rated vehicles OK', 'Any day', 'Knows every market site.', true, false, 96),
  ('pr', 'Priya Raman', '0400 000 377', 'Footscray', 22, 28, array['fryer','register']::text[], '2024-02', 'Full', 'Mon – Fri evenings, weekends', '', true, false, 100),
  ('jl', 'Jordan Lee', '0400 000 491', 'Brunswick', 31, 36, array['fryer']::text[], '2023-06', 'Full', 'Weekends', 'Uni on Tue/Wed.', true, false, 88),
  ('le', 'Lee Nguyen', '0400 000 526', 'Noble Park', 44, 48, array['tows','fryer']::text[], '2024-10', 'Full · tow-rated vehicles OK', 'Wed – Sun', 'Lives south-east, good for Dandenong side.', true, false, 95),
  ('ma', 'Maya Abdi', '0400 000 640', 'Clayton', 39, 44, array['tows','register']::text[], '2025-01', 'Full · tow-rated vehicles OK', 'Any day except Fri', '', true, false, 97),
  ('ak', 'Aisha Khan', '0400 000 783', 'Werribee', 8, 13, array['fryer','register']::text[], '2025-03', 'Full', 'Wed – Sat', 'Slow to reply to texts, call if urgent.', true, false, 79),
  ('nr', 'Noah Rossi', '0400 000 915', 'Keysborough', 47, 52, array['register']::text[], '2026-11', 'Probationary', 'Weekends', 'Trial period, pair with a lead.', true, true, null),
  ('dk', 'Dan Kowalski', '0400 000 201', 'Sunshine', 18, 24, array['lead','tows','fryer']::text[], '2020-02', 'Full · tow-rated vehicles OK', '—', 'Overseas until Feb.', false, false, 94),
  ('eh', 'Ella Hart', '0400 000 334', 'Point Cook', 12, 16, array['register']::text[], '2025-06', 'Full', '—', 'Left Oct 2026.', false, false, 90)
  on conflict do nothing;
insert into trailers (id, name, other_brand, gas_checked, oil_checked, oil_events_since, tyres_checked, rego_due, gas_compliance, status, note, sort) values
  ('2fryer', '2 Fryer', false, '2026-11-28', '2026-12-03', 1, '2026-06-10', '2027-05-01', '2027-09-01', 'ready', null, 0),
  ('small', 'Small Trailer', false, '2026-12-01', '2026-11-20', 3, '2026-09-02', '2027-03-01', '2027-07-01', 'ready', null, 1),
  ('crown', 'Crown', false, '2026-12-01', '2026-11-26', 3, '2026-10-05', '2027-04-01', '2027-08-01', 'ready', null, 2),
  ('crown2', 'Crown 2', false, '2026-12-01', '2026-11-15', 5, '2026-10-05', '2027-04-01', '2027-08-01', 'ready', null, 3),
  ('crown3', 'Crown 3', false, '2026-11-14', '2026-11-29', 2, '2026-09-14', '2027-03-01', '2027-07-01', 'gas-due', null, 4),
  ('crown4', 'Crown 4', false, '2026-12-01', '2026-11-22', 2, '2026-10-05', '2027-04-01', '2027-08-01', 'ready', null, 5),
  ('wsmall', 'Werribee Small', false, '2026-11-30', '2026-11-10', 0, '2026-07-20', '2027-01-15', '2027-03-01', 'ready', null, 6),
  ('wbig', 'Werribee Big', false, '2026-11-30', '2026-11-30', 1, '2026-07-20', '2027-01-15', '2027-03-01', 'ready', null, 7),
  ('b1', 'B1', false, '2026-12-01', '2026-11-16', 4, '2026-08-11', '2027-06-01', '2027-02-01', 'ready', null, 8),
  ('b2', 'B2', false, '2026-11-16', '2026-11-02', 6, '2026-08-11', '2027-06-01', '2027-02-01', 'gas-due', null, 9),
  ('alien', 'Alien Fries', true, '2026-12-01', '2026-11-25', 1, '2026-09-30', '2027-02-01', '2027-05-01', 'ready', null, 10),
  ('chubby', 'Chubby Spuds', true, '2026-12-03', '2026-11-25', 2, '2026-09-30', '2027-02-01', '2027-05-01', 'ready', null, 11),
  ('juice', 'Juice Box', true, '2026-11-20', '2026-11-20', 0, '2026-11-28', '2027-01-01', '2027-05-01', 'service', 'Tyre blowout 28 Nov · Werribee Tyres · back Thu', 12)
  on conflict do nothing;
insert into cars (id, name, tows, rego_due, service_km, odometer, tyres, fuel_card, sort) values
  ('car1', 'Car 1 · white ute', 'large', '2027-02-01', 90000, 89210, 'ok', 'Card 1', 0),
  ('car2', 'Car 2 · black ute', 'large', '2027-08-01', 70000, 61780, 'ok', 'Card 2', 1),
  ('car3', 'Car 3 · van', 'small', '2026-12-17', 152000, 148420, 'ok', 'Card 3', 2),
  ('car4', 'Car 4 · runabout', 'none', '2027-05-01', 40000, 34050, 'worn', '—', 3)
  on conflict do nothing;
insert into equipment (id, name, kind, detail, where_now, returned, fuel, service, note) values
  ('gen1', 'Generator 1', 'generator', 'Honda 2.2 kVA', 'In B1 · Gumbuya World', false, 'Full', 'ok', null),
  ('gen2', 'Generator 2', 'generator', 'Honda 2.2 kVA', 'Warehouse · bay A', true, 'Half', 'ok', null),
  ('gen3', 'Generator 3', 'generator', 'Yamaha 3 kVA · the big one', 'Warehouse · bay A', true, 'Full', 'due', '120 h since service'),
  ('lightsA', 'Lights A', 'lights', '2 × LED tower + stand', 'Warehouse · shelf 2', true, null, 'ok', null),
  ('lightsB', 'Lights B', 'lights', '2 × LED tower + stand', 'Warehouse · shelf 2', true, null, 'ok', '1 bulb out')
  on conflict do nothing;
insert into events (id, source, title, date, start_time, end_time, venue, address, suburb, km, mins, type, crowd, arrival, closing, needed_crew, leave_time, trailer_id, trailer_custom, car_id, car_custom, potato, lights, generator, priority_notes, management_notes, map_url, roster_sent_at, multi_day_of) values
  ('e49a', 'demo', 'Werribee Christmas Carols', '2026-11-30', '16:00', '21:00', 'Werribee Park', 'K Rd, Werribee South VIC 3030', 'Werribee South', 18, 24, 'Council', 3000, '14:30', '21:00', 3, '13:50', 'wbig', null, 'car1', null, 8, 'Lights A', 'Generator 3', '', '', null, '2026-11-30T09:00', null),
  ('e49b', 'demo', 'St Kilda Night Market', '2026-12-03', '17:00', '22:00', 'O''Donnell Gardens', 'Jacka Blvd, St Kilda VIC 3182', 'St Kilda', 28, 36, 'Market', 2000, '15:30', '22:00', 3, '14:35', '2fryer', null, 'car2', null, 6, 'Lights A', null, '', 'Bump-in from 3:00pm, vehicles off site by 4:30pm.
Your site: Row C, bay 12. 15 A power at the pole.
Trading 5:00pm – 10:00pm, no pack-down before 9:45pm.
Site manager: Gary 0400 000 000.', null, '2026-12-03T09:00', null),
  ('e49c', 'demo', 'Queen Vic Summer Night Market', '2026-12-05', '17:00', '22:00', 'Queen Victoria Market', 'Queen St, Melbourne VIC 3000', 'Melbourne', 20, 30, 'Market', 5000, '15:00', '22:00', 3, '14:15', 'crown4', null, 'car1', null, 9, null, null, '', 'Bump-in from 3:00pm, vehicles off site by 4:30pm.
Your site: Row C, bay 12. 15 A power at the pole.
Trading 5:00pm – 10:00pm, no pack-down before 9:45pm.
Site manager: Gary 0400 000 000.', null, '2026-12-05T09:00', null),
  ('e49d', 'demo', 'Gumbuya World · Summer weekend', '2026-12-05', '10:00', '18:00', 'Gumbuya World', '2705 S Gippsland Hwy, Tynong VIC 3813', 'Tynong', 92, 68, 'Festival', 4000, '08:30', '18:00', 3, '07:05', 'b1', null, 'car2', null, 10, null, 'Generator 1', '', '', null, '2026-12-05T09:00', null),
  ('e49e', 'demo', 'Gumbuya World · Summer weekend', '2026-12-06', '10:00', '18:00', 'Gumbuya World', '2705 S Gippsland Hwy, Tynong VIC 3813', 'Tynong', 92, 68, 'Festival', 4000, '08:30', '18:00', 3, '07:05', 'b1', null, 'car2', null, 10, null, 'Generator 1', '', '', null, '2026-12-06T09:00', 'e49d'),
  ('e49f', 'demo', 'Coburg Carnevale', '2026-12-06', '11:00', '17:00', 'Bridges Reserve', 'Bell St, Coburg VIC 3058', 'Coburg', 34, 40, 'Cultural', 2500, '09:30', '17:00', 3, '08:35', 'crown2', null, 'car1', null, 7, null, null, '', '', null, '2026-12-06T09:00', null),
  ('e49g', 'demo', 'Mornington Racecourse Market', '2026-12-06', '09:00', '14:00', 'Mornington Racecourse', '320 Racecourse Rd, Mornington VIC 3931', 'Mornington', 88, 70, 'Market', 1500, '07:30', '14:00', 2, '06:05', 'b2', null, 'car3', null, 4, null, null, '', '', null, '2026-12-06T09:00', null),
  ('e50a', 'demo', 'Werribee Christmas Carols', '2026-12-07', '16:00', '21:00', 'Werribee Park', 'K Rd, Werribee South VIC 3030', 'Werribee South', 18, 24, 'Council', 3000, '14:30', '21:00', 3, '13:50', 'wbig', null, 'car1', null, 8, 'Lights A', 'Generator 3', '', '', null, '2026-12-07T09:00', null),
  ('e50b', 'demo', 'Wilandra Rise PS 2026 Fun Fair', '2026-12-09', '15:30', '17:30', 'Wilandra Rise PS', '25 Aayana Street, Clyde North VIC 3978', 'Clyde North', 64, 58, 'School', 600, '13:00', '17:30', 2, '11:45', 'crown2', null, 'car1', null, 6, null, null, 'Enter via Aayana St, staff carpark is concrete so no pegs. School bell at 3:30 — expect a rush straight away.', 'Arrival time: 1:00pm – 1:30pm
Location: Staff carpark (concrete surface)
Closing time: 5:30pm
Food trucks may continue trading after 5:30pm because they are outside the school grounds.

Setup
Bring everything required for your individual setup. A staff member will meet you at the carpark and direct you to your allocated spot. Refer to the attached school map for site arrangements.', 'demo://map', '2026-12-07T14:02', null),
  ('e50c', 'demo', 'St Peter''s Primary School · Christmas fair', '2026-12-09', '16:00', '19:00', 'St Peter''s Primary School', '93 Cambridge Rd, Clayton VIC 3168', 'Clayton', 46, 48, 'School', 800, '14:00', '19:00', 2, '12:55', 'crown3', null, 'car2', null, 5, null, 'Generator 2', '', 'Arrival from 2:00pm via the Cambridge Rd gate. Oval is closed, set up on the basketball courts. Closing 7:00pm.', null, '2026-12-07T14:05', null),
  ('e50d', 'demo', 'Toyota Altona · Staff family day', '2026-12-10', '11:00', '14:00', 'Toyota Altona', '155 Bergin Rd, Altona North VIC 3025', 'Altona North', 9, 14, 'Corporate', 400, '09:30', '14:00', 2, '09:00', 'crown2', null, 'car2', null, 4, null, null, 'Corporate — black shirts, no music. Invoice client, no cash sales.', '', null, '2026-12-07T14:10', null),
  ('e50e', 'demo', 'St Kilda Night Market', '2026-12-10', '17:00', '22:00', 'O''Donnell Gardens', 'Jacka Blvd, St Kilda VIC 3182', 'St Kilda', 28, 36, 'Market', 2000, '15:30', '22:00', 3, '14:35', '2fryer', null, 'car1', null, 6, 'Lights A', null, '', 'Bump-in from 3:00pm, vehicles off site by 4:30pm.
Your site: Row C, bay 12. 15 A power at the pole.
Trading 5:00pm – 10:00pm, no pack-down before 9:45pm.
Site manager: Gary 0400 000 000.', null, '2026-12-07T14:12', null),
  ('e50f', 'demo', 'Point Cook College · End-of-year fete', '2026-12-11', '12:00', '15:30', 'Point Cook College', '18-50 Ponsford Dr, Point Cook VIC 3030', 'Point Cook', 11, 16, 'School', 900, '10:30', '15:30', 2, '09:55', 'small', null, 'car3', null, 5, null, null, '', 'Arrival time: 1:00pm – 1:30pm
Location: Staff carpark (concrete surface)
Closing time: 5:30pm
Food trucks may continue trading after 5:30pm because they are outside the school grounds.

Setup
Bring everything required for your individual setup. A staff member will meet you at the carpark and direct you to your allocated spot. Refer to the attached school map for site arrangements.', 'demo://map', '2026-12-07T14:15', null),
  ('e50g', 'demo', 'Moonee Valley Twilight Market', '2026-12-11', '17:30', '22:30', 'Moonee Valley Racecourse', 'Gate 1, McPherson St, Moonee Ponds VIC 3039', 'Moonee Ponds', 26, 32, 'Market', 2500, '15:30', '22:30', 3, '14:40', 'crown', null, 'car1', null, 7, 'Lights B', null, '', 'Bump-in from 3:00pm, vehicles off site by 4:30pm.
Your site: Row C, bay 12. 15 A power at the pole.
Trading 5:00pm – 10:00pm, no pack-down before 9:45pm.
Site manager: Gary 0400 000 000.', null, '2026-12-07T14:18', null),
  ('e50h', 'demo', 'Dandenong Christmas Night Market', '2026-12-11', '18:00', '23:00', 'Dandenong Market', '40 Cleeland St, Dandenong VIC 3175', 'Dandenong', 52, 54, 'Market', 3000, '16:00', '23:00', 3, null, 'crown', null, null, null, 8, null, null, '', 'Bump-in 4pm sharp through the Cleeland St loading dock. 15 A power supplied. Trading 6–11pm.', null, null, null),
  ('e50i', 'demo', 'Gumbuya World · Summer weekend', '2026-12-12', '10:00', '18:00', 'Gumbuya World', '2705 S Gippsland Hwy, Tynong VIC 3813', 'Tynong', 92, 68, 'Festival', 4000, '08:30', '18:00', 3, '07:05', 'b1', null, 'car2', null, 10, null, 'Generator 3', 'Trailer stays on site overnight. Generator comes home both nights.', '', null, '2026-12-07T14:20', null),
  ('e50j', 'demo', 'Sunshine Lunar Festival', '2026-12-12', '11:00', '16:00', 'Sunshine Plaza forecourt', 'Hampshire Rd, Sunshine VIC 3020', 'Sunshine', 16, 22, 'Council', 2000, '09:30', '16:00', 3, '08:50', 'crown3', null, 'car3', null, 6, null, null, '', '', null, '2026-12-07T14:22', null),
  ('e50k', 'demo', 'Williamstown wedding · Hassan & Lina', '2026-12-12', '16:00', '23:00', 'Seaworks', '82 Nelson Pl, Williamstown VIC 3016', 'Williamstown', 15, 21, 'Private', 180, '15:15', '23:00', 2, '14:35', 'chubby', null, 'car1', null, 3, null, null, 'Twistas + soft drinks only, no hot dogs. Wedding colours gold & white, keep the signage tidy. Bring the gift-box flyers.', 'Enter via Ann St gate, trailer bay 3. 1 × 15 A on site. Pack-down by 11pm, no reversing beeper after 10pm. Site contact Dana 0400 000 000.', null, '2026-12-07T14:25', null),
  ('e50l', 'demo', 'Queen Vic Summer Night Market', '2026-12-12', '17:00', '22:00', 'Queen Victoria Market', 'Queen St, Melbourne VIC 3000', 'Melbourne', 20, 30, 'Market', 5000, '15:00', '22:00', 3, '14:15', 'crown4', null, null, null, 9, null, null, '', 'Bump-in from 3:00pm, vehicles off site by 4:30pm.
Your site: Row C, bay 12. 15 A power at the pole.
Trading 5:00pm – 10:00pm, no pack-down before 9:45pm.
Site manager: Gary 0400 000 000.', null, '2026-12-07T14:28', null),
  ('e50m', 'demo', 'Gumbuya World · Summer weekend', '2026-12-13', '10:00', '18:00', 'Gumbuya World', '2705 S Gippsland Hwy, Tynong VIC 3813', 'Tynong', 92, 68, 'Festival', 4000, '08:30', '18:00', 3, '07:05', 'b1', null, 'car2', null, 10, null, 'Generator 3', '', '', null, '2026-12-07T14:20', 'e50i'),
  ('e50n', 'demo', 'Mornington Racecourse Market', '2026-12-13', '09:00', '14:00', 'Mornington Racecourse', '320 Racecourse Rd, Mornington VIC 3931', 'Mornington', 88, 70, 'Market', 1500, '07:30', '14:00', 2, '06:05', 'b2', null, 'car3', null, 4, null, null, '', '', null, '2026-12-07T14:30', null),
  ('e50o', 'demo', 'Coburg Carnevale', '2026-12-13', '11:00', '17:00', 'Bridges Reserve', 'Bell St, Coburg VIC 3058', 'Coburg', 34, 40, 'Cultural', 2500, '09:30', '17:00', 3, '08:35', 'crown2', null, 'car1', null, 7, null, null, '', '', null, '2026-12-07T14:32', null),
  ('e50p', 'demo', 'Docklands Summer Sounds', '2026-12-13', '15:00', '21:00', 'Victoria Harbour Promenade', 'Docklands VIC 3008', 'Docklands', 19, 28, 'Festival', 3000, '13:00', '21:00', 2, null, 'juice', null, null, null, 5, null, null, '', '', null, null, null),
  ('e51a', 'demo', 'Hoppers Crossing Secondary · Carols', '2026-12-15', '17:00', '20:00', 'Hoppers Crossing SC', 'Fraser St, Hoppers Crossing VIC 3029', 'Hoppers Crossing', 7, 12, 'School', 700, '15:30', '20:00', 2, '15:00', 'wsmall', null, null, null, null, null, null, '', '', null, null, null),
  ('e51b', 'demo', 'Toyota Altona · Night shift BBQ', '2026-12-16', '19:00', '22:00', 'Toyota Altona', '155 Bergin Rd, Altona North VIC 3025', 'Altona North', 9, 14, 'Corporate', 300, '17:30', '22:00', 2, null, 'crown2', null, null, null, null, null, null, '', '', null, null, null),
  ('e51c', 'demo', 'St Kilda Night Market', '2026-12-17', '17:00', '22:00', 'O''Donnell Gardens', 'Jacka Blvd, St Kilda VIC 3182', 'St Kilda', 28, 36, 'Market', 2000, '15:30', '22:00', 3, null, '2fryer', null, null, null, null, null, null, '', 'Bump-in from 3:00pm, vehicles off site by 4:30pm.
Your site: Row C, bay 12. 15 A power at the pole.
Trading 5:00pm – 10:00pm, no pack-down before 9:45pm.
Site manager: Gary 0400 000 000.', null, null, null),
  ('e51d', 'demo', 'Tarneit Rise PS · Twilight fair', '2026-12-18', '16:00', '19:00', 'Tarneit Rise PS', '7 Bonnievale Ave, Tarneit VIC 3029', 'Tarneit', 12, 17, 'School', 900, '14:00', '19:00', 2, null, 'small', null, null, null, null, null, null, '', 'Arrival time: 1:00pm – 1:30pm
Location: Staff carpark (concrete surface)
Closing time: 5:30pm
Food trucks may continue trading after 5:30pm because they are outside the school grounds.

Setup
Bring everything required for your individual setup. A staff member will meet you at the carpark and direct you to your allocated spot. Refer to the attached school map for site arrangements.', null, null, null),
  ('e51e', 'demo', 'Moonee Valley Twilight Market', '2026-12-18', '17:30', '22:30', 'Moonee Valley Racecourse', 'Gate 1, McPherson St, Moonee Ponds VIC 3039', 'Moonee Ponds', 26, 32, 'Market', 2500, '15:30', '22:30', 3, null, 'crown', null, null, null, null, null, null, '', '', null, null, null),
  ('e51f', 'demo', 'Dandenong Christmas Night Market', '2026-12-18', '18:00', '23:00', 'Dandenong Market', '40 Cleeland St, Dandenong VIC 3175', 'Dandenong', 52, 54, 'Market', 3000, '16:00', '23:00', 3, null, 'b2', null, null, null, null, null, null, '', '', null, null, null),
  ('e51g', 'demo', 'Werribee Christmas Festival', '2026-12-19', '12:00', '21:00', 'Chirnside Park', 'Watton St, Werribee VIC 3030', 'Werribee', 8, 13, 'Council', 6000, '10:00', '21:00', 4, null, 'wbig', null, null, null, null, null, null, '', '', null, null, null),
  ('e51h', 'demo', 'Queen Vic Summer Night Market', '2026-12-19', '17:00', '22:00', 'Queen Victoria Market', 'Queen St, Melbourne VIC 3000', 'Melbourne', 20, 30, 'Market', 5000, '15:00', '22:00', 3, null, 'crown4', null, null, null, null, null, null, '', 'Bump-in from 3:00pm, vehicles off site by 4:30pm.
Your site: Row C, bay 12. 15 A power at the pole.
Trading 5:00pm – 10:00pm, no pack-down before 9:45pm.
Site manager: Gary 0400 000 000.', null, null, null),
  ('e51i', 'demo', 'Chadstone Christmas Night Market', '2026-12-19', '16:00', '22:00', 'Chadstone car park F', '1341 Dandenong Rd, Chadstone VIC 3148', 'Chadstone', 44, 46, 'Market', 4000, '14:00', '22:00', 3, null, 'b1', null, null, null, null, null, null, '', '', null, null, null),
  ('e51j', 'demo', 'Altona Beach Sunday Market', '2026-12-20', '09:00', '14:00', 'Logan Reserve', 'Pier St, Altona VIC 3018', 'Altona', 11, 15, 'Market', 1200, '07:30', '14:00', 2, null, 'wsmall', null, null, null, null, null, null, '', '', null, null, null),
  ('e51k', 'demo', 'Mornington Racecourse Market', '2026-12-20', '09:00', '14:00', 'Mornington Racecourse', '320 Racecourse Rd, Mornington VIC 3931', 'Mornington', 88, 70, 'Market', 1500, '07:30', '14:00', 2, null, 'b2', null, null, null, null, null, null, '', '', null, null, null)
  on conflict do nothing;
insert into event_crew (event_id, staff_id, status, position, checklist, photo_urls, report_start, report_end, report_sales, report_notes, report_submitted_at) values
  ('e49a', 'sp', 'confirmed', 0, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], '16:00', '21:00', 2975, 'Big night, ran out of chicken salt', '2026-11-30T23:40'),
  ('e49a', 'jl', 'confirmed', 1, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], '16:00', '21:00', 0, '', '2026-11-30T23:40'),
  ('e49a', 'ak', 'confirmed', 2, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], '16:00', '21:00', 0, '', '2026-11-30T23:40'),
  ('e49b', 'pr', 'confirmed', 0, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], null, null, null, null, null),
  ('e49b', 'ma', 'confirmed', 1, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], '17:00', '22:30', 0, '', '2026-12-03T23:40'),
  ('e49b', 'le', 'confirmed', 2, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], '17:00', '22:30', 0, 'Ran out of Moroccan salt', '2026-12-03T23:40'),
  ('e49c', 'sp', 'confirmed', 0, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], '17:00', '22:00', 3860, '', '2026-12-05T23:40'),
  ('e49c', 'nr', 'confirmed', 1, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], '17:00', '22:00', 0, '', '2026-12-05T23:40'),
  ('e49c', 'ma', 'confirmed', 2, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], '17:00', '22:00', 0, 'Noah did great on register', '2026-12-05T23:40'),
  ('e49d', 'tm', 'confirmed', 0, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], '10:00', '18:00', 6210, 'Generator 1 left in B1, sorry — will grab Wed', '2026-12-05T23:40'),
  ('e49d', 'le', 'confirmed', 1, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], '10:00', '18:00', 0, '', '2026-12-05T23:40'),
  ('e49d', 'jl', 'confirmed', 2, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], '10:00', '18:00', 0, '', '2026-12-05T23:40'),
  ('e49e', 'tm', 'confirmed', 0, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], '10:00', '18:00', 5880, '', '2026-12-06T23:40'),
  ('e49e', 'le', 'confirmed', 1, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], '10:00', '18:00', 0, '', '2026-12-06T23:40'),
  ('e49e', 'jl', 'confirmed', 2, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], '10:00', '18:00', 0, '', '2026-12-06T23:40'),
  ('e49f', 'sp', 'confirmed', 0, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], '11:00', '17:00', 2140, '', '2026-12-06T23:40'),
  ('e49f', 'ak', 'confirmed', 1, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], null, null, null, null, null),
  ('e49f', 'pr', 'confirmed', 2, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], '11:00', '17:00', 0, '', '2026-12-06T23:40'),
  ('e49g', 'ma', 'confirmed', 0, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], null, null, null, null, null),
  ('e49g', 'nr', 'confirmed', 1, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], null, null, null, null, null),
  ('e50a', 'sp', 'confirmed', 0, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], '16:00', '21:00', 3120, '', '2026-12-07T23:40'),
  ('e50a', 'jl', 'confirmed', 1, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], '16:00', '21:00', 0, '', '2026-12-07T23:40'),
  ('e50a', 'ak', 'confirmed', 2, array['Gas','Oil','Batter box','Flour','Flag','Speaker','Price sign','Money box','Eftpos']::text[], array['demo://photo-1','demo://photo-2']::text[], '16:00', '21:00', 0, '', '2026-12-07T23:40'),
  ('e50b', 'sp', 'confirmed', 0, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50b', 'ak', 'confirmed', 1, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50c', 'tm', 'confirmed', 0, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50c', 'le', 'sent', 1, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50d', 'tm', 'confirmed', 0, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50d', 'nr', 'sent', 1, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50e', 'pr', 'confirmed', 0, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50e', 'ma', 'confirmed', 1, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50e', 'le', 'confirmed', 2, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50f', 'ak', 'sent', 0, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50g', 'jl', 'confirmed', 0, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50g', 'sp', 'confirmed', 1, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50g', 'tm', 'confirmed', 2, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50i', 'ma', 'confirmed', 0, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50i', 'le', 'confirmed', 1, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50i', 'nr', 'confirmed', 2, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50j', 'pr', 'confirmed', 0, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50j', 'jl', 'confirmed', 1, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50k', 'tm', 'confirmed', 0, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50k', 'ak', 'sent', 1, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50l', 'sp', 'confirmed', 0, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50l', 'nr', 'confirmed', 1, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50l', 'ma', 'confirmed', 2, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50m', 'ma', 'confirmed', 0, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50m', 'le', 'confirmed', 1, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50m', 'nr', 'confirmed', 2, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50n', 'jl', 'confirmed', 0, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50n', 'pr', 'confirmed', 1, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50o', 'tm', 'confirmed', 0, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50o', 'ak', 'confirmed', 1, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e50o', 'sp', 'confirmed', 2, array[]::text[], array[]::text[], null, null, null, null, null),
  ('e51a', 'sp', 'unsent', 0, array[]::text[], array[]::text[], null, null, null, null, null)
  on conflict do nothing;
insert into availability_requests (week_start, requested_at) values
  ('2026-12-07', '2026-11-30T09:00'),
  ('2026-12-14', '2026-12-07T09:00')
  on conflict do nothing;
insert into availability (week_start, staff_id, days, replied_at) values
  ('2026-12-07', 'sp', '{"2026-12-07":"yes","2026-12-08":"no","2026-12-09":"yes","2026-12-10":"no","2026-12-11":"yes","2026-12-12":"yes","2026-12-13":"yes"}'::jsonb, '2026-11-30T09:12'),
  ('2026-12-07', 'tm', '{"2026-12-07":"no","2026-12-08":"yes","2026-12-09":"yes","2026-12-10":"yes","2026-12-11":"yes","2026-12-12":"yes","2026-12-13":"yes"}'::jsonb, '2026-11-30T10:40'),
  ('2026-12-07', 'pr', '{"2026-12-07":"yes","2026-12-08":"yes","2026-12-09":"no","2026-12-10":"yes","2026-12-11":"yes","2026-12-12":"yes","2026-12-13":"yes"}'::jsonb, '2026-11-30T09:40'),
  ('2026-12-07', 'jl', '{"2026-12-07":"yes","2026-12-08":"no","2026-12-09":"no","2026-12-10":"no","2026-12-11":"yes","2026-12-12":"yes","2026-12-13":"yes"}'::jsonb, '2026-11-30T11:05'),
  ('2026-12-07', 'le', '{"2026-12-07":"no","2026-12-08":"no","2026-12-09":"yes","2026-12-10":"yes","2026-12-11":"yes","2026-12-12":"yes","2026-12-13":"yes"}'::jsonb, '2026-11-30T18:30'),
  ('2026-12-07', 'ma', '{"2026-12-07":"yes","2026-12-08":"yes","2026-12-09":"yes","2026-12-10":"yes","2026-12-11":"no","2026-12-12":"yes","2026-12-13":"yes"}'::jsonb, '2026-12-01T07:55'),
  ('2026-12-07', 'ak', '{"2026-12-07":"yes","2026-12-08":"no","2026-12-09":"yes","2026-12-10":"yes","2026-12-11":"yes","2026-12-12":"yes","2026-12-13":"yes"}'::jsonb, '2026-12-02T20:10'),
  ('2026-12-07', 'nr', '{"2026-12-07":"no","2026-12-08":"no","2026-12-09":"no","2026-12-10":"yes","2026-12-11":"no","2026-12-12":"yes","2026-12-13":"yes"}'::jsonb, '2026-12-01T12:00'),
  ('2026-12-14', 'sp', '{"2026-12-14":"no","2026-12-15":"yes","2026-12-16":"yes","2026-12-17":"yes","2026-12-18":"yes","2026-12-19":"yes","2026-12-20":"no"}'::jsonb, '2026-12-07T09:12'),
  ('2026-12-14', 'pr', '{"2026-12-14":"yes","2026-12-15":"yes","2026-12-16":"no","2026-12-17":"yes","2026-12-18":"yes","2026-12-19":"yes","2026-12-20":"yes"}'::jsonb, '2026-12-07T09:40'),
  ('2026-12-14', 'jl', '{"2026-12-14":"yes","2026-12-15":"no","2026-12-16":"no","2026-12-17":"yes","2026-12-18":"yes","2026-12-19":"yes","2026-12-20":"yes"}'::jsonb, '2026-12-07T11:05'),
  ('2026-12-14', 'le', '{"2026-12-14":"no","2026-12-15":"no","2026-12-16":"yes","2026-12-17":"yes","2026-12-18":"yes","2026-12-19":"yes","2026-12-20":"yes"}'::jsonb, '2026-12-07T18:30'),
  ('2026-12-14', 'ma', '{"2026-12-14":"yes","2026-12-15":"yes","2026-12-16":"yes","2026-12-17":"yes","2026-12-18":"no","2026-12-19":"yes","2026-12-20":"yes"}'::jsonb, '2026-12-08T07:55')
  on conflict do nothing;
insert into messages (id, at, to_staff, to_all, kind, body, event_id, status) values
  ('m1', '2026-11-30T09:00', null, true, 'availability', 'Which days can you work next week (7–13 Dec)? Tap to answer: hq.twistabros.com.au/a/…', null, 'simulated'),
  ('m2', '2026-12-07T09:00', null, true, 'availability', 'Which days can you work next week (14–20 Dec)? Tap to answer: hq.twistabros.com.au/a/…', null, 'simulated'),
  ('m3', '2026-12-07T14:02', 'sp', false, 'roster', 'You''re on a shift 🍟 Wed 10 Dec · Wilandra Rise PS Fun Fair · LEAVE warehouse 12:00…', 'e50b', 'simulated'),
  ('m4', '2026-12-07T14:02', 'ak', false, 'roster', 'You''re on a shift 🍟 Wed 10 Dec · Wilandra Rise PS Fun Fair · LEAVE warehouse 12:00…', 'e50b', 'simulated'),
  ('m5', '2026-12-08T00:30', 'pr', false, 'report', 'How did St Kilda go? Send your hours, sales and notes: hq.twistabros.com.au/r/…', 'e49b', 'simulated'),
  ('m6', '2026-12-08T09:00', 'pr', false, 'nudge', 'Still need your report for St Kilda Night Market (Thu). 30 seconds: hq.twistabros.com.au/r/…', 'e49b', 'simulated')
  on conflict do nothing;
insert into maintenance_log (id, at, what, target, by, cost, note) values
  ('l1', '2026-12-01', 'Gas swapped', 'Crown, Crown 2, Crown 4, B1', 'Admin', null, null),
  ('l2', '2026-11-30', 'Gas swapped', 'Werribee Big', 'Sam · from trailer check', null, null),
  ('l3', '2026-11-28', 'Repair', 'Juice Box', 'Admin', 380, 'Tyre blowout on Monash, towed to Werribee Tyres'),
  ('l4', '2026-11-28', 'Gas swapped', '2 Fryer', 'Admin', null, null),
  ('l5', '2026-11-22', 'Oil changed', 'Crown 4', 'Maya · from trailer check', null, null),
  ('l6', '2026-11-14', 'Gas swapped', 'Crown 3', 'Admin', null, null)
  on conflict do nothing;
insert into settings (key, value) values ('warehouse', '{"name":"Warehouse","suburb":"Laverton North","address":""}') on conflict do nothing;
