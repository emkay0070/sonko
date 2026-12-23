import { CourtVenueId, CourtVenueInput, normalizeVenueId } from './types';
import { WorldPlaceId } from './progression';

import kampalaCompoundImg from '../assets/images/hero_sonko_courtyard_play_1795599933272.jpg';
import primarySchoolyardImg from '../assets/images/ugandan_primary_school_ref_1795604000745.jpg';
import entebbeLakesideImg from '../assets/images/world_entebbe_lakeshore_1795599934486.jpg';
import tradingCentreImg from '../assets/images/world_trading_centre_1795885425741.jpg';
import ndereFestivalImg from '../assets/images/world_ndere_lanterns_1795599935013.jpg';

export const WORLD_PLACE_IMAGES: Record<WorldPlaceId, string> = {
  kampala_compound: kampalaCompoundImg,
  primary_schoolyard: primarySchoolyardImg,
  entebbe_lakeside: entebbeLakesideImg,
  trading_centre: tradingCentreImg,
  ndere_festival: ndereFestivalImg,
};

export const COURT_VENUE_IMAGES: Record<CourtVenueId, string> = {
  kampala_murram: kampalaCompoundImg,
  primary_schoolyard: primarySchoolyardImg,
  entebbe_sand: entebbeLakesideImg,
  trading_centre: tradingCentreImg,
  ndere_night: ndereFestivalImg,
};

export function getWorldPlaceImage(placeId: WorldPlaceId): string {
  return WORLD_PLACE_IMAGES[placeId] ?? kampalaCompoundImg;
}

export function getCourtVenueImage(venueId: CourtVenueInput | string): string {
  return COURT_VENUE_IMAGES[normalizeVenueId(venueId)] ?? kampalaCompoundImg;
}
