const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/auth");
const { searchPlaces, searchVillages, placeDetails, route, reverseGeocode } = require("../controllers/mapsController");

// The maps proxy uses the server's Google API key, so only signed-in users may call it.
router.use(protect);
router.get("/places", searchPlaces);
router.get("/villages", searchVillages);
router.get("/place-details", placeDetails);
router.get("/reverse", reverseGeocode);
router.get("/route", route);

module.exports = router;
