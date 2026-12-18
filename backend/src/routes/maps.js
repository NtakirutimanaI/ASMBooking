const express=require('express');
const router=express.Router();
const {searchPlaces,searchVillages,placeDetails,route,reverseGeocode}=require('../controllers/mapsController');
router.get('/places',searchPlaces);
router.get('/villages',searchVillages);
router.get('/place-details',placeDetails);
router.get('/reverse',reverseGeocode);
router.get('/route',route);
module.exports=router;

