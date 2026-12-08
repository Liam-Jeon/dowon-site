import * as React from "react"
import { useEffect, useMemo, useRef, useState } from "react"
import { addPropertyControls, ControlType, RenderTarget } from "framer"

/*
 * STOSA Color Harmony
 * -------------------
 * Pick one colour; the engine proposes the rest of the kitchen and explains why.
 *
 * Score per pair = blend of
 *   (1) DATA  — co-occurrence statistics learned from the official STOSA kitchen photography
 *               (scene palettes extracted with k-means in CIELAB). We measure how often colours
 *               close to A and B appear together as distinct surfaces in the same real kitchen,
 *               relative to chance (lift), weighted by how much evidence exists.
 *   (2) THEORY — colour-harmony rules in LCh: lightness contrast, hue relation
 *               (analogous / complementary / neutral support), chroma balance, undertone.
 */

const FONT = `"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif`

/* ---------- data (generated) ---------- */
// official: [name, hex, models, type(0 lacquer, 1 wood, 2 ceramic/HPL)]
// scenes:   [model, framer image id, "L,a,b,weight%;..."]
const DATA: { official: [string, string, string, number][]; scenes: [string, string, string][] } = {"official":[["Abu Dhabi White Silk","#EDEDED","Aliant",2],["Barro Satin","#706762","Aliant",2],["Basalt Black Satin","#424140","Aliant",2],["Bianco Ice","#FBFBFD","Aliant,Color Trend,Karma",0],["Bianco","#EBEBEB","Aliant,Dolce Vita,Infinity",2],["Borgogna","#5B2A25","Aliant,Color Trend,Karma",0],["Bromo","#536373","Aliant",0],["Calacatta","#EEEBE4","Aliant",2],["Canapa","#CFCFCF","Aliant,Color Trend,Karma",0],["Cemento","#555553","Aliant,Infinity,Metropolis",2],["Frost","#C9D3DD","Aliant,Color Trend,Karma",0],["Ghiaccio Cannete","#DBE1E1","Aliant",0],["Golden Moon","#D4CEC0","Aliant",2],["Grigio Daytona","#828E9A","Aliant",0],["Grafite Brown","#48433F","Aliant",2],["Grigio Cannete","#D0D2D3","Aliant",0],["Grigio Luna","#848C98","Aliant",0],["Lava","#4A515B","Aliant,Color Trend,Karma",0],["Lavagna","#434345","Aliant",2],["Limo Cannete","#ADACA1","Aliant",0],["Metropolitan","#302C29","Aliant",2],["Nero Cannete","#1E1E20","Aliant",0],["Nero","#171A1E","Aliant,Color Trend,Infinity",0],["Nero Street","#424242","Aliant",2],["Noce Onda","#988981","Aliant",1],["Ossido","#514C49","Aliant",2],["Pietra Di Luna","#ACA298","Aliant",2],["Pietra Di Piombo","#4D4A45","Aliant",2],["Platino","#B5C0CC","Aliant",0],["Shilin","#EAE7E3","Aliant",2],["Samas Oro","#515352","Aliant",2],["Shilin Silk","#EDECE7","Aliant",2],["Termocotto Onda","#615853","Aliant",1],["Terra","#565553","Aliant,Color Trend,Karma",0],["Testa Di Moro","#5A5552","Aliant",2],["Wulong","#695C56","Aliant",2],["Wulong Silk","#7D706A","Aliant",2],["Just White Silk","#F7F6F2","Aliant",2],["Nero Satin","#272226","Aliant",0],["Salina","#837E78","Aliant,Color Trend,Karma",0],["Blu Notte","#374954","Beverly",0],["Grigio Fango","#766959","Beverly",0],["Grigio Polvere","#B6B8AD","Beverly",0],["Menta","#78847A","Beverly",0],["Moro","#2D2C2E","Beverly",0],["Rosso Persia","#6B3E3B","Beverly",0],["Frassino Bianco","#F7F7ED","Beverly",1],["Frassino Crema","#F0ECD3","Beverly",1],["Frassino Savana","#C3BAA9","Beverly",1],["Malachite","#485B57","Beverly",0],["Bianco Cotone","#E8E4DB","Bolgheri",0],["Burro","#EEE7D4","Bolgheri,Color Trend,Karma",0],["Rovere Naturale","#B39170","Bolgheri",1],["Soya","#C5BBB1","Bolgheri",0],["Arena","#989085","Color Trend,Karma,Palio",0],["Asparago","#878D83","Color Trend,Karma",0],["Blu Storm","#0C4453","Color Trend,Karma,Palio",0],["Blu Zaffiro","#1D2C3F","Color Trend,Karma",0],["Bronze Lux","#856755","Color Trend",0],["Caffe","#6C5E53","Color Trend,Infinity,Karma",0],["Edera","#5E6651","Color Trend,Karma,Palio",0],["Felce","#938F76","Color Trend,Karma",0],["Ginepro","#4C5753","Color Trend,Karma",0],["Grigio Piacenza","#7B776E","Color Trend,Karma,Palio",0],["Lavaredo","#9C4A35","Color Trend,Karma",0],["Magnolia Lux","#CDC9BE","Color Trend",0],["Metal Lux","#483F38","Color Trend",0],["Ombra","#43423E","Color Trend,Karma,Palio",0],["Opale","#859393","Color Trend,Karma",0],["Pomice","#BAB2A7","Color Trend,Karma,Palio",0],["Sabbia","#E0CEB8","Color Trend,Karma",0],["Terracotta","#B36D3A","Color Trend,Karma",0],["Topazio","#D1A345","Color Trend,Karma",0],["Dust White","#F0F1F3","Color Trend",0],["Lino","#C3BCAD","Color Trend",0],["Avorio","#D7D6D4","Dolce Vita",0],["Azzurro Polvere","#9CA3AF","Dolce Vita",0],["Blu Nettuno","#3A4752","Dolce Vita",0],["Carbon","#5F5D5E","Dolce Vita",0],["Cenere","#CDC7C7","Dolce Vita",0],["Corda","#D9CCC6","Dolce Vita",0],["Grigio Fumo","#858587","Dolce Vita,Infinity,Karma",0],["Laguna","#969399","Dolce Vita",0],["Oliva","#62776E","Dolce Vita",0],["Plata","#E1DFE4","Dolce Vita",0],["Rosso Ossido","#722225","Dolce Vita",0],["Senape","#BBA354","Dolce Vita",0],["Seppia","#2C2626","Dolce Vita",0],["Tortora","#BBADA4","Dolce Vita",0],["Vaniglia","#D2CBBF","Dolce Vita",0],["Zinco","#D3D3D1","Dolce Vita",0],["Beige Arizona","#B2A89E","Infinity,Metropolis",0],["Beige Seta","#C0B1AA","Infinity,Metropolis",0],["Bianco Kos","#EEEEE6","Infinity,Metropolis",0],["Blu Fes","#394052","Infinity,Metropolis",0],["Blu Marino","#314347","Infinity,Metropolis",0],["Blu Shaba","#304854","Infinity,Metropolis",0],["Cacao Orinoco","#4F4745","Infinity,Metropolis",0],["Cachemere","#C7C3B8","Infinity,Karma,Metropolis",0],["Calce","#C2BFB8","Infinity,Metropolis",2],["Canna Di Fucile","#4C504F","Infinity,Metropolis",0],["Castoro Ottawa","#968979","Infinity,Metropolis",0],["Cemento Bianco","#D7D8D2","Infinity,Metropolis",2],["Cemento Dark","#302D28","Infinity,Metropolis",2],["Cemento Visone","#989085","Infinity,Metropolis",2],["Giallo Evora","#C1916D","Infinity,Metropolis",0],["Ginseng","#9E9286","Infinity,Metropolis",0],["Grau","#6B6A68","Infinity,Metropolis",0],["Grigio Antrim","#858786","Infinity,Metropolis",0],["Grigio Aragona","#4D4D4D","Infinity,Metropolis",0],["Grigio Bromo","#585D61","Infinity,Metropolis",0],["Grigio Efeso","#BABAB8","Infinity,Metropolis",0],["Grigio Freddo","#969694","Infinity,Metropolis",0],["Grigio Londra","#7B7670","Infinity,Metropolis",0],["Larice Brown","#5B4C3C","Infinity,Metropolis",1],["Malta Cenere","#C3B8B4","Infinity,Metropolis",2],["Malta Ombra","#918684","Infinity,Metropolis",2],["Nebbia","#C8C6C7","Infinity,Karma,Metropolis",0],["Nero Ingo","#393939","Infinity,Metropolis",0],["Noce Eucalipto","#927762","Infinity,Metropolis",1],["Rosso Jaipur","#644240","Infinity,Metropolis",0],["Rosso Namib","#7E3E35","Infinity,Metropolis",0],["Rovere Anice","#A38878","Infinity,Metropolis",1],["Rovere Conero","#423C38","Infinity,Metropolis",1],["Rovere Cumino","#212121","Infinity,Metropolis",1],["Rovere Liquirizia","#61524A","Infinity,Metropolis",1],["Rovere Nodato","#8F7058","Infinity,Metropolis",1],["Rovere Sole","#C1A786","Infinity,Metropolis",1],["Verde Comodoro","#57605D","Infinity,Metropolis",0],["Verde Kitami","#829593","Infinity,Metropolis",0],["Verde Pistacchio","#849A97","Infinity,Metropolis",0],["Rovere Corteccia","#403232","Karma",1],["Rovere Essenza","#C4A893","Karma",1],["Alu","#9F948E","Kaya",0],["Bianco Soft","#F7F7F5","Kaya",0],["Brio","#9DA79E","Kaya",0],["Conchiglia","#E8E2D4","Kaya",0],["Ink","#525C65","Kaya",0],["Noce Svezia","#7E5F44","Kaya",1],["Pola","#D8D8CE","Kaya",0],["Rovere Cortina","#5A4636","Kaya",1],["Sand","#C9BFB5","Kaya",0],["Siena","#A85954","Kaya",0],["Slate Grey","#736D69","Kaya",0],["Smoke Grey","#827771","Kaya",0],["Tropea","#BCA288","Kaya",0],["Vanilla Ice","#BCB0A0","Kaya",0],["Cobalt Grey","#82786F","Lumia",0],["Cotton","#DAD4C6","Lumia",0],["Milk White","#F4F2E5","Lumia",0],["Duna","#977D70","Metropolis,Young",0],["Rovere Moro","#413D3C","Metropolis",1],["Artico","#F0F1EC","Metropolis,Young",0],["Basalto","#454545","Metropolis,Young",0],["Steppa","#D0CABE","Metropolis,Young",0],["Rovere Cacao","#4D3F34","Natural",1],["Rovere Malto","#7A5C43","Natural",1],["Rovere Sabbia","#B58959","Natural",1],["Rovere Termocotto Cannettato","#29221D","Natural",1],["Noce Elegant","#84715D","Natural",1],["Rovere Termocotto","#26201A","Natural",1],["Frassino Porcellana","#E9E7DA","Palio",1],["Rovere Marsala","#85634E","Palio",1],["Rovere Tufo","#B1916B","Palio",1],["Black Matt","#010101","Sveva",0],["White Matt","#F7F7F5","Sveva",0],["Giada","#5F6B67","Young",0],["Noce Marino","#9C8877","Young",1],["Oltremare","#294354","Young",0],["Rovere Moka","#3B3A36","Young",1]],"scenes":[["Aliant","e7GLNxvcHjYqNjtZC009CdmY.jpg","66,1,6,24;76,0,5,19;88,0,2,15;46,3,9,12;56,2,8,12;23,1,4,9;35,3,8,9"],["Aliant","gedtzntm3rsQGeH9aHbFw5fGMw.jpg","19,0,2,22;32,0,2,18;68,2,5,17;59,3,7,14;44,1,3,13;79,2,3,12;91,1,-1,6"],["Aliant","W4aavtgTuWU8OXR74PmB7tr9UM.jpg","89,0,2,25;80,0,3,23;65,1,2,23;58,3,10,15;48,3,10,8;36,-1,6,4"],["Aliant","dpvTb5MoNPYuBlHhRsobjO43tCU.jpg","53,1,8,21;78,0,4,19;67,1,6,19;38,2,8,18;23,1,6,13;91,0,2,9"],["Aliant","3dq8a1s5rsvW0s16lknVjCVJi3c.jpg","74,1,3,19;62,1,4,18;25,-1,-2,15;87,0,2,14;49,2,7,13;45,0,-2,12;31,1,9,9"],["Aliant","outxf0FjmhPaBvo1YrMZhNySA.jpg","77,1,8,21;68,1,8,19;86,0,5,18;59,1,8,16;47,0,10,11;34,1,9,10;19,0,8,5"],["Aliant","","66,1,9,30;76,1,8,28;55,2,9,13;37,3,10,11;89,0,6,10;22,1,7,7"],["Aliant","kLJuY9vC2Oz5YguSuhVBolSrEs.jpg","77,1,8,33;84,1,7,20;66,1,10,15;55,2,9,14;27,1,5,8;42,2,9,6;15,0,3,4"],["Aliant","lteHSYMycZYKu9Dpyv2sM3zyk.jpg","80,2,7,36;62,2,10,27;15,2,7,12;46,3,10,11;27,3,12,8;30,1,4,5"],["Aliant","1upAkokp5Cfx4LQWj9a18OXaA.jpg","81,-1,1,20;70,0,2,19;41,0,2,14;93,0,-2,14;57,0,3,14;29,0,1,13;13,2,-5,6"],["Aliant","XfTfmWK2462BVnwuQVz1Vsig2PU.jpg","67,0,6,27;61,0,6,22;84,0,2,15;52,1,10,13;75,-2,6,11;39,1,9,10"],["Aliant","","91,-9,8,28;94,-9,8,28;96,-7,8,16;88,-12,11,10;87,-10,8,10;83,-14,15,5"],["Aliant","","20,0,0,45;22,0,0,32;19,0,0,17"],["Aliant","9osv3NFOLwFlqGi3aB7bLVN9FME.jpg","70,1,4,33;82,0,5,18;43,5,12,14;54,4,11,12;39,1,5,11;24,0,2,10"],["Aliant","SavYClvrdpjK8vmtjxWktDc4Qhk.jpg","67,1,8,19;57,1,9,17;83,0,6,16;37,2,10,15;46,2,10,14;28,3,9,11;16,0,0,8"],["Aliant","Wxho8N4yr3BcIylCKRExYs3Vzs.jpg","51,4,11,22;67,2,10,19;59,4,14,18;41,5,12,14;32,2,5,12;18,2,5,10;79,1,8,6"],["Aliant","b5PRXb3ryLgrubYz9NRqrqbe7w.jpg","69,0,6,40;58,1,7,19;85,-1,3,15;47,1,6,12;18,0,4,7;34,0,6,7"],["Aliant","","56,-10,0,25;58,-10,0,24;61,-10,0,18;53,-10,0,17;65,-10,0,6;50,-10,0,5;59,-10,1,4"],["Beverly","X7oKU995HCNe62MYYaTRFwUa8.jpg","29,0,4,24;21,18,9,19;13,-2,0,14;52,0,4,14;70,0,2,14;42,18,12,12"],["Beverly","3l05AmlDHIBbmobzGXnzGSOBU.jpg","54,-7,5,30;81,-2,5,20;43,-5,6,14;67,-6,4,13;18,-8,6,10;29,-2,8,10"],["Beverly","0orOHoWEiLdqjedgv78NyI0Ozh8.jpg","31,1,4,22;14,0,0,16;69,0,6,16;89,0,6,16;49,2,6,12;37,10,21,10;66,-2,25,8"],["Beverly","X9YFGz4JoRYfIdZlSnHJ62vht8Q.jpg","22,-1,1,29;44,-1,3,20;68,-2,2,15;88,-2,6,14;63,9,20,13;33,12,16,8"],["Beverly","l7eLu1qsMTmaPB1vhtIlYszJM.jpg","77,-2,6,21;33,-7,9,18;15,0,4,15;30,1,4,14;64,0,8,14;50,6,15,12;44,2,6,6"],["Beverly","ESF7umTWRrcAkbiBjf0xVHOQfhY.jpg","73,-4,6,19;42,-4,7,18;26,-5,8,18;83,-3,6,14;58,-6,6,13;23,4,15,12;57,7,21,7"],["Beverly","amOC2wOSGfHaOIgEUILSXfc4s.jpg","50,6,15,22;32,5,14,21;48,-4,7,16;36,-1,4,14;71,-1,3,10;90,-2,0,10;18,0,4,7"],["Beverly","nwoQTQVzvBRrJeUpj5NLORXHY.jpg","68,-2,7,27;50,-5,8,21;39,-4,8,17;85,-3,4,13;28,-1,6,9;16,-4,4,9"],["Beverly","vh0H6MZTrmCAw5sHL1oBH6ROCbo.jpg","30,-1,2,20;16,-1,0,19;69,-3,6,15;87,-2,4,13;50,-2,4,13;34,14,12,11;54,6,19,9"],["Beverly","AoONDdk7yh1uqjtVCzg9vCYIM.jpg","18,-2,2,25;28,0,3,24;67,1,9,18;45,0,4,13;88,0,4,11;51,6,16,8"],["Beverly","h7y5XzHRiTa0RAKXR9euU8gks.jpg","77,-1,6,20;66,-2,7,20;36,-2,7,17;50,-2,6,16;21,-2,4,13;90,-1,2,9;50,6,16,5"],["Beverly","TqsO8UCIUCNzSYzlAb6MafNjzg.jpg","43,2,10,32;52,2,10,19;33,2,10,17;61,-1,4,11;21,2,10,10;12,-2,-3,7;79,1,9,5"],["Beverly","WijFQHFPmcroo2NvbkiRxSj3Iiw.jpg","56,-3,6,24;67,1,11,20;44,-2,7,16;31,-4,9,12;52,5,16,10;17,-4,5,10;81,-3,6,9"],["Bolgheri","xWqC1LNoxt0p2o8yuPOHArSBA.jpg","54,2,9,27;43,2,7,21;66,2,8,19;30,3,8,17;17,2,6,9;83,1,6,8"],["Bolgheri","XIHAtRZO8AOZOr46ael4XCmmM.jpg","64,2,14,26;76,1,13,25;87,1,9,19;48,3,14,13;29,3,12,8;55,9,28,6;79,8,25,4"],["Bolgheri","QFxcjuXBm2pYbt3lxIFJaUBQ8.jpg","42,5,11,23;53,5,11,20;29,5,9,19;14,3,6,16;69,3,9,12;84,0,4,9"],["Bolgheri","eOe6y70JQgspKiu5wHVbYRSm54.jpg","90,0,2,27;79,0,5,25;64,1,5,17;45,12,24,12;46,-1,7,8;64,6,25,7;24,7,14,5"],["Bolgheri","rNNpddAlpTXCVKS3jdknlKsGk.jpg","75,1,6,28;63,2,8,22;51,3,8,15;88,0,1,13;37,2,7,11;20,2,4,10"],["Bolgheri","sqsV6083npHYhCC7UCtLIGgQaY.jpg","70,2,10,25;88,0,6,17;64,9,24,15;49,10,24,14;54,3,10,13;29,7,22,10;27,2,9,6"],["Bolgheri","5sng7V0fmBVy06C0LCC0eYQKYbg.jpg","71,1,6,27;81,0,4,22;61,2,8,18;91,0,1,14;47,2,8,10;29,1,8,7"],["Bolgheri","2VDaukPIZN7HnclSkAavRebm7E.jpg","85,0,6,21;39,9,23,18;55,10,26,17;70,6,22,16;13,0,4,10;31,1,5,9;56,2,8,9"],["Bolgheri","6techjef3IwkvUy4xYZfRIoARU.jpg","73,1,12,20;14,0,6,20;62,10,27,14;33,1,7,13;57,2,12,13;87,0,6,12;42,9,23,7"],["Bolgheri","TsgdSgnKrxTgh5VHxymI1gW12M.jpg","27,5,12,18;49,3,9,18;39,3,8,18;60,2,9,17;71,2,9,13;14,3,8,8;86,1,5,7"],["Bolgheri","8f3bf77L8KbPcNK34wSzIIcMQ.jpg","66,3,9,26;74,2,9,24;82,1,7,21;26,2,7,12;39,2,7,7;54,2,6,6"],["Bolgheri","pROZuAqiTFzGWScjYvfxbWhanyI.jpg","61,2,9,20;52,2,7,20;42,1,10,14;72,2,8,14;30,2,8,13;86,1,4,10;15,2,6,8"],["Bolgheri","OiwVzF26X9PrFWqYolR7UnrUc.jpg","73,1,5,25;65,2,8,23;53,2,10,15;81,0,4,14;39,2,10,9;90,0,-1,8;22,1,8,6"],["Bolgheri","eajwx2rhFAqITHH77IE7miSvZFs.jpg","80,1,4,35;87,1,3,22;71,1,6,20;41,0,6,7;30,0,6,7;59,1,8,5;18,-1,6,5"],["Bolgheri","jQ8JNkiM2yw5p0deC9gF0wvPjmk.jpg","44,9,25,23;63,8,25,18;16,2,6,15;42,3,10,14;62,3,10,13;26,7,20,10;82,3,11,7"],["Bolgheri","daYFnYjLF96pw0eUq4nzfZz9Gc.jpg","76,1,10,28;90,0,6,17;60,1,12,16;42,3,15,14;54,7,23,11;70,4,20,9;23,0,7,5"],["Color Trend","3fhzdUwSaLSOituUvPGy5VYOk.jpg","62,2,8,26;52,3,9,24;72,1,6,19;38,0,8,12;22,1,6,12;85,0,4,6"],["Color Trend","B5K33bnT7XJBozqTcZ77UOBj84.jpg","69,-1,7,21;59,0,9,18;49,-1,8,15;36,-1,6,14;78,-1,6,14;88,-1,2,10;28,1,6,8"],["Color Trend","hN5tZVgk5uZGnosEsTwfEYOwVuY.jpg","86,0,1,24;73,1,2,21;60,1,3,15;46,1,4,13;53,5,12,13;34,2,8,8;16,1,3,6"],["Color Trend","","51,1,7,31;68,2,10,20;84,0,8,17;39,3,9,12;36,9,18,7;57,9,19,6;22,1,8,6"],["Color Trend","","63,4,11,24;12,0,1,22;75,2,10,16;50,1,9,14;91,0,7,14;32,1,5,8"],["Color Trend","FEh5BM8Aq9H3ZPAJ7w1VymHWjg.jpg","79,1,10,34;72,2,11,24;60,2,12,15;87,0,9,8;47,4,14,7;32,2,9,6;15,-1,4,6"],["Color Trend","N0RKcgYMZfhQsYAlyKvkH1IUYo.jpg","83,-1,10,51;92,-1,4,13;35,1,12,11;71,-2,12,9;55,0,13,8;17,-1,7,6"],["Color Trend","","73,0,11,29;83,0,9,20;63,2,15,17;93,-1,7,11;50,3,17,11;36,4,18,10"],["Color Trend","ZVL28dG75SGivdrTPH7mSM6Xao.jpg","59,3,10,21;47,2,8,18;69,3,12,16;17,0,3,14;30,4,12,13;83,1,10,10;46,8,17,8"],["Color Trend","ykBldNj1ahoOGtXWfU6dGsRBHUY.jpg","79,0,7,22;88,0,7,19;68,0,9,18;56,3,14,16;42,3,13,12;70,3,16,7;23,1,9,6"],["Color Trend","pTKc2GVu5uSEF9HfPq2Qmsv8w8.jpg","43,2,9,22;52,2,10,18;70,1,5,17;29,1,5,15;17,2,4,14;86,0,2,12"],["Color Trend","RC7HUdSRiIMMQmIUpIXNKvZ7o.jpg","68,-1,6,30;53,-3,5,21;38,-2,6,14;88,0,2,12;48,3,14,8;58,2,13,8;22,0,4,7"],["Color Trend","nWsloatgSkbT4txQqrgh6HNpVE.jpg","45,-3,5,21;35,-2,6,20;54,-3,6,19;62,-2,7,19;70,-1,4,9;24,0,4,7;78,0,2,4"],["Color Trend","PruPMj8NZFccBcl8op7ypxj3RRI.jpg","48,4,8,20;58,4,12,20;19,2,5,18;65,2,8,16;75,1,6,10;38,3,7,9;88,0,2,6"],["Color Trend","","48,-2,5,18;89,0,3,18;75,0,4,16;60,0,7,16;21,3,9,15;34,-2,3,12;16,-2,-1,7"],["Dolce Vita","XA5jgbNQqJRtGTaPdVjqI7iWg.jpg","40,4,9,18;61,3,7,17;70,3,6,15;51,4,9,15;77,1,5,14;88,2,5,12;25,4,8,10"],["Dolce Vita","ko3SoFGZZGp6ynt8njLOD78WxcM.jpg","55,1,5,20;43,2,6,19;66,1,5,18;76,1,5,15;88,0,3,12;32,2,15,10;25,1,6,7"],["Dolce Vita","DYH9AKqbefoifDT58eRLH4HTt4.jpg","74,0,3,30;61,1,4,21;51,1,4,16;37,0,6,13;87,0,5,12;54,3,13,6"],["Dolce Vita","XuQktfz67NlFvEn74onN67b8.jpg","18,-2,-6,23;62,2,2,18;50,2,3,14;76,2,3,13;35,2,4,12;89,1,2,11;37,-2,-10,9"],["Dolce Vita","dObASqBwzEgRkkPfTmk3q3ql680.jpg","41,4,8,20;53,4,8,18;29,2,6,18;63,3,7,14;18,3,7,13;73,2,6,10;88,2,4,6"],["Dolce Vita","nxTGrTtkrtvwnCz7tXmhRmZjU.jpg","36,4,7,22;65,3,7,20;51,5,8,19;20,4,6,14;86,2,6,12;33,14,9,10;33,31,18,4"],["Dolce Vita","qi077PmVJXOEQD7orWnXEDUMrQo.jpg","35,1,4,22;49,4,7,18;63,1,4,16;78,-1,5,16;19,0,4,16;90,-2,3,9"],["Dolce Vita","ZF7ggaAHos1Fu3yOIPnufaOKpk.jpg","61,2,10,21;51,3,10,21;73,1,10,18;39,3,9,12;29,3,7,11;89,0,4,9;18,2,4,7"],["Dolce Vita","KBE0rOxXw39Uq8pjPI5oSJoQWU.jpg","84,1,1,21;92,1,1,19;76,1,2,18;65,2,3,13;53,2,5,12;37,1,2,9;21,1,2,8"],["Dolce Vita","B0ck0p6JH6FCidQxHtV4NwGj9E.jpg","81,1,8,25;89,1,4,23;71,2,14,15;72,3,6,14;58,4,13,11;40,6,15,7;23,5,13,6"],["Dolce Vita","IsbhtkgpXBfLY2sCkwLotoyF4Y.jpg","31,3,7,19;67,2,9,17;43,3,7,16;76,2,7,14;56,3,10,14;89,1,4,12;18,1,4,9"],["Dolce Vita","9WpdMlrDKQ4GRNQtT6HR4A8jbo.jpg","57,0,2,20;44,0,4,18;70,0,3,17;85,-1,4,15;33,0,4,13;19,-1,3,11;58,1,13,6"],["Dolce Vita","h1YD5FqRzzpo4jVzbWBJVqaNI4.jpg","34,2,3,20;23,2,3,18;13,2,1,16;42,3,5,15;54,2,5,13;68,3,6,12;83,2,5,7"],["Dolce Vita","iMYLcGVRhqR7sFrv0e8p0M7LE.jpg","38,3,8,21;47,3,8,20;58,3,8,20;28,4,9,15;71,2,7,12;85,2,7,9;18,2,5,4"],["Dolce Vita","JVMAxrulkxclEhYTsANUhJFsYc.jpg","55,1,7,21;43,1,6,18;84,1,4,16;31,2,8,15;69,1,6,14;17,2,11,9;17,1,3,7"],["Dolce Vita","UGt91nhVmenhVkk4yQdxotsbbc.jpg","87,0,7,36;45,0,5,15;78,0,7,13;34,1,5,12;69,0,7,9;55,0,6,8;23,0,3,7"],["Dolce Vita","7KMVbITe8WjomuUeHLpMpMaxq30.jpg","74,1,4,23;47,2,6,20;62,1,6,19;36,2,6,16;88,0,3,15;22,2,7,6"],["Dolce Vita","a9EQPf5WCaB3mI6k0iXMZNCGRVo.jpg","76,1,4,30;55,2,5,21;65,2,5,19;43,2,5,13;88,0,3,8;25,3,5,5"],["Dolce Vita","6w1hAOjP9E0bd82XjBegJMyrRj8.jpg","33,33,19,22;18,4,5,22;52,3,8,20;35,4,8,17;79,3,8,10;18,26,16,8"],["Dolce Vita","LluagOePFJkXXV40nXMGs4klS8A.jpg","36,-4,-11,23;53,1,1,21;82,2,6,15;69,1,2,15;39,2,4,15;16,-3,-7,11"],["Dolce Vita","zAxCMf9Ag0LztpuvLYj4AS7EKg.jpg","54,0,5,26;69,0,4,19;80,0,4,17;45,0,5,15;30,-1,5,11;16,0,2,10"],["Dolce Vita","xR36jrFNdqZCBokmb82y5Cd9Og.jpg","61,3,7,22;49,2,7,18;38,3,8,18;74,3,7,16;26,3,8,10;13,2,3,8;89,2,4,7"],["Infinity","jAmCU9zQzdwCi2mBCzXqy3KNf84.jpg","80,1,5,31;70,1,6,19;88,0,4,11;44,1,7,11;20,4,10,10;56,-1,6,10;32,2,7,9"],["Infinity","wLMKQIgs4VwwsyhMrB1qIEOiNo.jpg","55,3,9,27;69,0,5,18;79,0,4,18;42,4,8,17;29,2,8,8;90,0,2,7;18,0,3,6"],["Infinity","yMpTTxJgweCvrj1a3e6STpRt1A.jpg","68,0,6,23;76,0,5,22;61,1,7,20;52,3,10,14;42,3,7,13;21,6,11,4"],["Infinity","4dg8ry0YalsE5NzXUQI6RroaE.jpg","71,0,4,24;62,1,5,19;41,2,5,16;86,0,2,14;50,1,5,13;32,3,7,8;20,3,6,7"],["Infinity","AJEh945JCQk6xWlUa6J8EkSdzb4.jpg","58,-5,5,22;33,-1,5,17;47,-4,5,17;81,0,4,15;70,-3,5,10;90,0,2,9;15,0,3,9"],["Infinity","MKDcBoMv3pJKL26Tw1JlwByvc.jpg","63,1,7,26;76,1,5,26;88,0,3,14;49,2,8,14;34,2,7,12;15,-1,3,6"],["Infinity","FVxBIGK6LyyhXydyR9tmqEA6JlM.jpg","56,1,7,24;78,0,5,21;68,0,4,14;37,0,6,13;21,1,10,12;90,-1,1,10;47,8,20,6"],["Infinity","3xMlcUkaVU1v1b84fmhyn0WTK98.jpg","32,3,7,20;45,4,8,18;70,1,5,15;83,0,2,14;56,2,5,13;20,2,5,11;63,2,10,8"],["Infinity","aLzVGthnbBlaJxLed1BUQAKix4.jpg","79,0,3,27;54,1,5,21;68,0,6,15;42,2,8,14;26,4,8,11;90,-1,1,7;60,-10,18,5"],["Infinity","WR0a5jb9tiTseQQkfsCQPPJPIQ.jpg","75,0,6,22;40,3,8,18;88,0,4,18;52,3,10,14;64,2,7,12;64,4,18,11;22,1,4,5"],["Infinity","Zt9hu9RKbz2syrmJZi8TBtuVgI.jpg","84,0,1,29;76,0,3,20;56,7,17,13;43,4,12,12;62,1,5,11;93,0,0,9;22,0,4,5"],["Infinity","WZr73XKUcuRnagXU19rSDaTTXak.jpg","61,3,9,29;74,2,8,26;87,0,5,17;47,3,10,12;32,0,4,8;61,1,2,4;17,0,2,4"],["Infinity","vZBSzvzwf3L3kPcsOWR9VdQOk.jpg","74,0,6,22;61,0,6,22;47,-1,6,19;87,0,4,16;24,3,7,10;35,0,6,6;13,2,6,5"],["Infinity","fW5uqXmU7b8Gf9fXYhrM263is.jpg","39,5,12,24;77,0,4,19;56,2,9,19;92,-1,2,14;31,-6,-12,10;21,-6,-10,8;22,0,7,6"],["Infinity","uEmUZRMKtYvkD6n51oN1b1goch4.jpg","21,0,2,22;36,1,5,17;54,2,9,15;79,-1,5,14;65,4,14,14;67,1,5,11;92,0,2,8"],["Infinity","","85,0,2,38;82,-1,3,30;77,-1,3,16;48,0,1,6;13,-2,2,5"],["Karma","laWKOZU6QCijkQwIQf7R7u0nBk.jpg","56,1,5,25;85,0,4,22;69,1,4,21;19,0,6,12;38,0,5,10;19,23,11,9"],["Karma","7nTf3e4Mluw0UAFvnFnCcgBgPrs.jpg","36,0,3,22;43,5,8,22;25,0,4,18;14,0,5,17;48,-1,3,9;63,0,2,8;80,0,3,4"],["Karma","9Z4mu7H9K7I4alO7iMMomMe2e5I.jpg","38,2,5,39;62,2,5,22;21,1,4,14;85,-1,4,9;64,9,54,7;53,10,49,6;43,6,20,4"],["Karma","Z0yGutgdVKMg6M706lzMdW4U.jpg","26,2,5,22;86,0,0,22;34,1,3,14;51,2,4,13;43,2,4,10;17,2,5,10;64,1,3,9"],["Karma","3n3zVPkGUQf1iH6tuaqDPLsOww.jpg","29,1,5,29;65,1,3,20;47,1,7,18;86,-1,1,13;69,9,57,8;74,-5,10,7;54,11,49,5"],["Karma","B1O8K1KdPVs0wT3CNdenAAcolQ0.jpg","71,1,3,24;80,0,2,18;61,1,4,17;49,1,4,12;20,0,5,12;34,1,6,10;91,0,1,8"],["Karma","dCNlmv8YfhX3FqefUCq2xy44.jpg","18,2,7,23;69,1,6,19;82,1,6,17;60,1,6,16;31,0,8,12;46,1,8,11"],["Karma","tlo5psrrA0cwH5MYPyObk6riaAo.jpg","77,0,3,32;35,-1,6,14;54,1,7,13;44,2,10,13;88,0,1,11;65,2,6,10;19,-1,4,9"],["Karma","HsuBGyqK7R72LbmX61Ztt8w6n8.jpg","41,1,6,17;76,0,4,16;89,-1,2,16;31,0,6,16;48,3,8,16;56,0,4,11;20,-2,6,6"],["Karma","f5qNJswiktvodbRURYhaKIQ1d8.jpg","66,0,2,24;92,0,0,21;85,0,0,20;76,1,1,12;24,1,0,11;49,1,1,10"],["Karma","HrYFoGH04mu0S1DDMt9JfuLFIQ.jpg","55,0,3,19;38,0,7,18;90,0,1,18;71,0,3,15;62,4,19,12;22,0,2,11;78,3,19,6"],["Karma","Yv1sXkZXDYdmDgZJZnywDxxVkM.jpg","83,0,1,35;24,1,-2,22;90,0,1,16;39,1,-2,10;95,0,1,8;68,1,1,8"],["Kaya","","51,3,9,23;35,3,10,22;14,0,0,16;64,2,7,14;82,2,6,11;50,9,24,8;66,6,23,6"],["Kaya","","65,2,8,25;14,-2,5,18;31,2,8,16;50,2,8,14;79,1,6,13;43,10,22,9;37,-14,22,6"],["Kaya","","14,0,0,24;30,1,3,19;55,3,10,16;8,2,3,15;22,1,2,11;64,3,10,11;46,3,10,5"],["Kaya","","80,1,11,26;36,-1,-5,21;55,2,7,16;21,2,7,13;66,5,22,11;47,7,23,7;53,-2,-7,6"],["Kaya","","85,0,4,22;55,-4,6,17;74,-1,6,16;19,1,5,14;38,-2,6,13;64,1,10,10;41,6,17,7"],["Kaya","","78,0,6,19;32,3,8,19;48,0,7,15;62,1,8,14;19,1,4,14;47,6,15,11;88,-1,5,8"],["Kaya","","52,1,10,21;67,1,9,20;28,-1,-5,14;18,-1,3,12;86,0,5,12;36,0,11,11;40,-1,-6,10"],["Lumia","","76,0,8,25;72,0,8,22;67,0,8,21;53,1,9,13;60,0,9,12;85,0,6,5"],["Lumia","","47,3,11,19;35,3,12,18;89,1,5,17;59,2,9,16;76,2,9,15;24,1,7,9;11,-1,5,6"],["Lumia","","66,1,9,20;75,0,8,20;84,0,6,20;51,2,10,18;35,2,8,13;15,3,9,6"],["Lumia","","58,2,8,24;47,31,19,21;89,1,6,17;74,6,10,16;46,8,18,10;26,26,19,8;18,3,7,4"],["Lumia","","76,2,6,25;49,3,7,16;33,2,7,15;17,1,5,14;67,4,17,14;89,0,3,9;44,6,19,7"],["Lumia","","74,2,7,21;64,2,8,20;39,1,11,13;88,1,4,12;9,0,7,12;54,1,10,11;25,1,11,10"],["Lumia","","84,0,7,19;61,1,9,19;50,1,9,18;73,0,8,14;26,2,9,12;38,1,10,11;14,1,6,6"],["Lumia","","84,0,1,45;96,-1,1,45"],["Metropolis","rywB0rAajQbD8Oss8x9oIJM6I.jpg","63,1,6,25;46,2,7,18;74,1,5,15;35,7,14,14;88,0,2,12;23,4,6,8;52,6,15,8"],["Metropolis","ArMHeWWLeEoOrTRaglkWYV1UxUY.jpg","82,0,4,20;72,1,5,20;59,1,5,19;48,2,6,15;92,0,2,14;30,1,7,7;12,-1,-13,5"],["Metropolis","CjlCYQXx8vXgNSCdW5fmlnOFx8.jpg","79,0,2,22;67,6,21,20;67,1,3,19;91,0,2,14;49,1,4,10;53,6,20,8;28,0,6,6"],["Metropolis","9iaStLmTFG3PdfJe3VrUw2FMJw.jpg","33,1,6,20;23,0,4,20;43,1,5,15;68,1,5,14;80,0,4,12;54,1,5,12;92,0,2,8"],["Metropolis","2ZAf1Zh21tU6rYRrAPzEePv0UvM.jpg","25,2,4,20;77,0,2,17;66,1,3,17;38,2,3,14;16,1,4,11;92,1,1,11;49,2,4,10"],["Metropolis","4IhJIUfa3ZmQwxE0M6SaFVOUprg.jpg","21,-7,-9,38;45,-6,-8,21;67,1,6,14;87,0,3,9;81,3,20,7;50,3,19,6;28,1,11,4"],["Metropolis","","62,2,10,27;19,-5,-6,20;81,0,7,18;42,-6,-9,12;44,2,10,12;74,3,16,10"],["Metropolis","CsL8XTAmGTYDwKmjSUQlun2OFBQ.jpg","26,-6,-9,21;44,-5,-7,20;17,1,5,16;34,3,9,14;60,4,15,10;86,2,17,10;78,-2,0,9"],["Metropolis","","60,2,9,40;75,1,7,25;49,1,10,16;66,1,21,7;90,0,4,6;37,6,16,4"],["Metropolis","","18,2,5,23;27,3,9,22;62,2,10,17;37,4,11,16;50,5,15,10;79,2,8,10"],["Metropolis","b1J9fBeTuXPgYdJnWz7AQKgGEI.jpg","19,1,4,26;85,0,7,22;66,1,10,14;35,0,10,13;48,3,14,12;77,-16,19,7;55,-14,14,7"],["Metropolis","wsyulXm8TGhsoP807ZZM9KhzA.jpg","20,0,3,33;35,3,12,23;88,0,5,14;54,2,15,14;76,1,11,8;38,-9,18,4"],["Metropolis","rmx7ujDKO0dxsGuFaPRjM16WNk.jpg","49,1,8,21;59,2,10,16;79,-1,0,16;40,1,7,15;58,-1,2,14;68,1,5,13;19,-2,-2,6"],["Metropolis","NVrVY8OC1vLI5oLOvlWkTBJwDc0.jpg","17,1,5,20;27,2,8,16;47,2,11,16;36,3,12,12;81,2,5,12;71,2,8,12;58,2,9,12"],["Metropolis","Lx7rGdeyW6Ycbw3IQpOimEwmqw.jpg","39,3,11,25;32,-9,-6,15;64,0,3,14;56,4,14,13;75,0,4,13;89,0,0,10;20,-2,1,9"],["Metropolis","rLQF1DALJdbBjWZkbxJzanzwe0k.jpg","65,-2,3,23;55,-1,4,23;45,0,5,14;26,-1,3,13;78,-2,1,10;89,-1,0,10;14,-3,2,9"],["Metropolis","rj4JZV8DEd3iui23nNIulx5VFs.jpg","16,-3,0,22;76,-1,2,20;67,-2,3,18;88,-1,2,12;56,-3,4,11;29,-2,1,11;43,-3,3,7"],["Metropolis","jHOBZoZR6RdoqZ3cMKm5vERMDM.jpg","60,2,11,30;70,1,8,21;86,0,3,16;40,3,15,9;35,-5,-8,8;18,-4,-3,7;78,3,19,7"],["Natural","EKkhbL5wcnnKyM9BuAquFKnHWE.jpg","35,0,5,24;78,0,2,24;90,0,1,13;46,0,4,12;26,0,5,12;62,0,3,10;18,0,4,5"],["Natural","W6lZkMetotPVjT7iv6eEeQ260.jpg","66,8,24,30;59,8,25,21;76,2,4,16;54,1,4,11;49,8,24,9;35,0,7,8;19,0,6,5"],["Natural","hy6YKHsyAK0AxjKmal1HetJp38.jpg","37,0,5,33;52,0,5,21;69,1,5,15;86,0,0,15;25,0,6,10;49,7,21,4"],["Natural","Hwd5aimPdkjRYxxngKrWQrcz6k.jpg","75,1,3,26;88,0,2,22;55,7,25,13;62,1,5,11;45,2,6,10;77,4,18,10;29,0,5,8"],["Natural","HmqrBhC5TCkskNBxOEQtbV4lRc.jpg","79,0,3,31;55,8,25,26;38,7,20,11;63,7,23,11;38,0,8,8;22,3,9,7;56,1,9,6"],["Natural","BM2XruPokXscu4xQOuuxQGFXKxI.jpg","51,1,8,18;43,7,17,17;30,5,14,17;25,-1,3,14;14,0,3,14;39,1,6,13;67,4,11,6"],["Natural","n9skxQiqhM0vsFlLBNd9aQIq1H8.jpg","47,2,6,26;26,0,1,20;76,0,2,16;36,0,0,15;58,0,1,11;16,0,0,10"],["Natural","9XtUx4c9pqfKTCytUEILCgTMw.jpg","21,0,3,23;35,1,1,17;37,7,18,14;68,0,4,13;49,3,1,12;63,7,19,12;86,0,4,9"],["Natural","Bivy0LuSDzK4FAN6F2Qiyll3Bqo.jpg","25,3,5,21;47,1,6,17;71,2,2,16;60,1,3,13;16,2,4,13;36,1,4,11;81,1,1,9"],["Natural","3ZTnIwiJwHSe7CdAgX3H88UQnaY.jpg","34,2,5,28;77,2,3,19;65,2,3,18;85,1,2,13;23,1,4,13;49,0,4,6"],["Natural","lnuOB7gXzwqLNMivUtMngbASGmQ.jpg","90,-1,1,18;50,1,4,18;76,0,1,16;18,-1,2,15;61,1,1,13;36,1,4,10;64,3,13,9"],["Natural","UR3R2mIMkbZHKMiW88VjIcpJkg.jpg","85,1,1,30;74,1,3,20;28,1,4,15;46,1,5,10;62,2,4,10;35,6,18,8;58,7,22,7"],["Natural","IhwfEJaN5J1n8rT4vKCbjgl9QFg.jpg","85,1,3,19;63,2,5,18;20,3,7,17;50,2,5,17;35,3,8,15;74,1,3,13"],["Natural","RhM1EewXuaOAtXFTSEuNMfucxI.jpg","41,0,-1,23;52,0,1,17;68,1,3,14;52,8,19,14;86,0,4,12;29,-1,-1,12;37,8,17,10"],["Natural","gaXaAPmcNAGGJG3dKB0pO60VRuU.jpg","56,1,3,21;89,1,0,15;41,0,4,14;75,1,1,14;17,-2,5,14;28,0,6,13;41,8,16,9"],["Natural","5ykmHlWnWtOCP179KojgmPVdo.jpg","78,0,2,17;44,1,6,16;91,-1,1,15;53,1,5,14;33,1,6,13;23,0,6,13;64,0,3,12"],["Natural","77IveEvjDvN8cLu7sUNgRNsPk.jpg","22,0,2,36;34,1,1,15;47,1,3,13;67,0,2,13;59,2,3,9;77,0,2,8;89,-1,2,6"],["Natural","w4jvnpJovHAm4I2DqTPU6pOJOxc.jpg","77,1,2,23;68,1,2,22;58,2,3,19;32,1,4,12;88,0,2,10;47,2,3,10;16,0,2,4"],["Natural","LEtybCxZNs4G3j0EfQoAazbfFwY.jpg","32,1,4,19;42,2,5,17;66,1,4,14;77,2,4,14;55,1,3,13;88,1,1,12;20,0,1,11"],["Natural","IlHK7e6D4rqvSQYLAJcdkrkrio.jpg","52,2,6,25;76,0,2,20;41,2,5,17;63,1,3,15;91,-1,1,13;22,0,0,6;67,2,10,4"],["Natural","tX8Nfag6pk2N6L3xeZ9DITiGV8.jpg","28,3,9,31;14,2,7,15;38,-3,3,14;17,-4,2,12;92,1,2,12;51,0,4,10;78,2,3,7"],["Natural","LaZO1iJcCOIVXrHHxnCKplBsY0.jpg","48,-2,5,18;89,0,3,18;75,0,4,16;60,0,7,16;21,3,9,15;34,-2,3,12;16,-2,-1,7"],["Palio","gjv2ckveQRU9hBxtQUMgk5c9tM.jpg","46,3,13,25;30,3,13,25;61,2,14,22;76,0,11,20;52,10,27,5"],["Palio","WgNRZFzfD9foF1Dr126jkkOsPnc.jpg","38,6,19,34;69,0,12,19;76,0,10,18;62,2,15,17;52,1,11,6;86,-1,6,5"],["Palio","g14olQHnEdrQIlL8javC6R7U5cE.jpg","77,-1,8,32;87,-1,7,21;66,-1,7,16;29,28,29,11;54,0,8,11;21,0,2,6"],["Palio","4R6NH0QLX3NI4OwenVyDV8CT0Y4.jpg","31,1,8,33;18,0,5,25;48,2,10,18;77,1,7,10;58,7,23,6;48,10,25,4;69,9,27,4"],["Palio","ivnGQPlL57v1zB3WR5w472yrPRk.jpg","82,0,6,24;24,0,4,21;91,-1,4,16;54,2,12,14;16,2,8,10;38,1,11,9;69,0,9,7"],["Palio","2hFv8pdtu3tipA0zKMjF664TWk.jpg","16,0,4,22;63,10,27,20;33,1,7,19;52,2,11,16;24,7,20,8;70,2,9,8;41,9,24,7"],["Palio","pspUtVNdjjeRDFlhLQgrmIOkww.jpg","80,0,7,17;52,1,14,16;90,-1,5,16;29,0,4,14;66,1,13,14;37,2,14,13;20,3,12,10"],["Palio","5QaZfoYnkYE7zfU0vE88X9PJgM.jpg","49,2,14,20;61,1,13,19;74,0,11,18;38,3,16,18;26,3,14,11;86,-2,7,9;58,10,28,6"],["Palio","b3BTsYFu4ooeMDelbEEVu4nfbQ.jpg","76,0,11,23;65,0,12,23;88,-1,10,17;54,1,16,16;40,2,17,11;23,-2,11,6;28,3,22,5"],["Palio","4qlDebAgQKZ5aHmwLZSW5NOOmtE.jpg","72,-2,9,19;29,-10,-12,18;61,0,13,18;42,5,20,14;46,0,10,11;28,1,12,11;88,-1,6,10"],["Palio","9Kt9YViqyfy2rwK608JaTurbYk.jpg","34,0,10,22;18,0,6,19;50,0,13,16;43,6,22,12;67,0,11,11;85,0,6,10;63,10,28,10"],["Palio","o8sPLDCHAmZ8gEwQkWGGa1xeEw.jpg","34,1,11,19;48,2,14,19;63,0,13,17;76,-1,9,15;88,-2,7,14;21,0,6,14"],["Palio","FCM6Rasyn4kYzBbhPU6GGvorTJE.jpg","41,0,12,19;73,-1,10,18;58,0,11,17;24,2,9,16;88,-2,6,16;60,9,28,8;44,9,24,6"],["Palio","lOBqOIgBqyFc0NHWdJbqEVlVZc.jpg","31,0,6,18;60,-3,9,16;75,-2,9,16;88,-2,6,13;18,0,6,13;45,-5,4,12;46,0,14,11"],["Palio","gWaNvr6kZ8TPDllU8OK2wu9Ii0.jpg","50,1,12,28;65,1,13,25;31,3,13,16;42,6,20,12;84,0,9,8;14,-1,1,5;25,-8,-9,5"],["Sveva","","86,-1,5,30;20,3,10,16;40,1,6,15;60,7,27,11;66,1,8,10;31,7,22,10;75,3,24,9"],["Sveva","","31,1,10,21;43,3,13,18;74,1,6,17;14,0,4,16;90,0,4,14;60,2,13,9;80,-4,19,5"],["Sveva","","81,0,5,40;72,0,6,32;87,0,4,19;61,1,8,5"],["Sveva","","82,0,5,31;54,3,10,22;72,2,7,22;22,2,8,10;36,6,17,9;59,6,21,5"],["Sveva","","19,-1,1,34;90,0,2,19;51,1,6,14;79,-3,5,11;66,0,6,10;35,2,7,10"],["Sveva","","22,0,2,27;33,-1,2,22;67,1,6,21;81,1,6,14;50,2,5,14"],["Sveva","","19,0,1,22;31,0,2,20;62,0,6,16;90,0,3,14;74,0,6,13;47,0,5,12"],["Young","","47,-6,1,28;35,-4,2,23;56,-5,1,16;21,-4,0,11;92,1,4,9;67,-3,0,7;84,1,4,6"],["Young","","83,-1,4,22;53,0,4,22;69,0,4,20;24,1,3,11;37,1,6,10;14,1,3,8;35,-5,-8,7"],["Young","","79,0,1,20;69,1,4,20;58,3,8,19;43,2,7,12;29,-1,3,11;52,13,40,10;15,-1,2,8"],["Young","","61,2,5,26;71,2,4,22;49,4,7,16;48,24,14,12;80,2,5,9;37,4,6,8;17,0,1,6"],["Young","","66,1,3,23;76,1,2,22;54,2,5,18;41,2,8,15;86,0,1,13;49,19,18,5;23,7,8,4"],["Young","","57,4,10,19;28,18,13,18;71,2,6,17;87,0,4,16;44,21,18,12;33,0,4,9;16,1,2,8"],["Young","","70,0,3,24;55,2,6,22;78,1,6,16;47,3,8,15;63,3,8,11;33,0,4,8;18,0,2,4"],["Young","","57,1,4,20;82,0,2,19;69,0,2,18;26,5,14,15;42,0,3,12;19,-1,1,8;44,6,17,8"],["Young","","59,2,6,27;38,2,7,21;67,2,7,19;50,3,8,18;87,-1,1,9;22,1,4,5"],["Young","","70,2,5,23;81,1,3,23;57,2,5,22;43,2,7,14;30,1,4,11"],["Young","","75,2,4,26;19,-2,0,26;30,-1,0,14;88,0,2,14;62,1,6,10;44,-1,3,6;47,8,11,4"],["Young","","76,1,3,35;67,2,8,21;60,1,4,18;48,4,10,11;89,0,2,11"],["Young","","82,0,3,30;39,-5,-9,18;47,-4,-8,14;31,0,2,14;15,0,0,9;56,-6,-12,9;65,0,2,6"],["Young","","50,-2,4,22;41,-3,4,20;21,0,3,16;73,0,3,15;32,-2,4,13;81,0,2,9;62,1,5,5"],["Young","","66,2,5,23;69,5,16,23;55,4,12,22;86,1,2,11;41,4,12,10;18,1,4,6;33,28,16,5"],["Young","","52,-4,5,20;76,-1,5,17;61,-4,5,16;87,0,3,16;40,-3,5,12;30,0,5,12;14,0,2,7"],["Young","","75,0,3,24;76,0,3,24;74,0,3,19;73,0,3,14;78,0,3,12;71,0,3,5"],["Young","","47,-6,1,22;48,-6,1,18;46,-6,1,18;44,-6,1,15;45,-6,1,13;51,-6,1,9;41,-6,1,5"],["Young","","60,2,7,21;46,1,9,19;64,3,17,16;72,1,5,16;27,1,5,11;86,0,1,10;36,29,16,8"],["Young","","33,-5,-9,20;76,0,4,18;87,0,3,15;20,1,4,15;32,2,5,12;50,1,5,11;65,0,5,10"],["Young","","75,1,6,21;62,1,7,18;84,0,4,17;47,5,11,16;61,7,14,15;33,3,7,7;19,2,4,7"],["Young","","49,-1,5,25;60,0,6,18;36,-1,5,18;72,0,5,13;22,1,4,12;82,0,3,11"],["Young","","76,1,8,23;43,-1,6,22;88,0,4,20;57,-1,4,16;59,4,14,9;25,2,9,8"],["Young","","76,0,5,25;44,-1,6,20;59,1,9,19;31,-1,6,15;91,0,2,8;16,-1,7,7;54,11,44,5"],["Young","","76,1,6,32;65,2,10,21;88,0,4,20;48,3,13,13;31,0,8,8;48,20,42,4"],["Young","","67,3,5,25;77,2,4,25;89,0,2,19;55,4,9,18;42,8,19,5;51,22,22,4;27,3,7,4"]]}
// configurator catalog (for "apply to studio"): doors [mat, sw, hex], stones [g, i, hex, name]
const KC: { doors: [number, number, string][]; stones: [number, number, string, string][] } = {"doors":[[0,0,"#E9E8E3"],[0,1,"#E6DECD"],[0,2,"#BDBAB3"],[0,3,"#CDBCA2"],[0,4,"#8E7765"],[0,5,"#A3AD98"],[0,6,"#6F7258"],[0,7,"#A8644A"],[0,8,"#8796A3"],[0,9,"#4A4A4A"],[0,10,"#2C3442"],[0,11,"#1E1E1E"],[1,0,"#ECEBE6"],[1,1,"#E4DCCB"],[1,2,"#C9C8C4"],[1,3,"#B5ADA2"],[1,4,"#CFC3B3"],[1,5,"#9C7E6A"],[1,6,"#8A4E37"],[1,7,"#6E7056"],[1,8,"#33443A"],[1,9,"#2F4B53"],[1,10,"#252B36"],[1,11,"#1C1C1C"],[2,0,"#EEEEEB"],[2,1,"#E8DFCC"],[2,2,"#D2C1A6"],[2,3,"#A9A9A6"],[2,4,"#5D6E7C"],[2,5,"#5E1F27"],[2,6,"#8B3A2B"],[2,7,"#1F3A30"],[2,8,"#22414A"],[2,9,"#1C2738"],[2,10,"#33363A"],[2,11,"#151515"],[3,0,"#EDEDEA"],[3,1,"#E7E2D7"],[3,2,"#D8CFC1"],[3,3,"#C3C3C0"],[3,4,"#A6A099"],[3,5,"#8F8378"],[3,6,"#9AA391"],[3,7,"#7D8C98"],[3,8,"#4F5644"],[3,9,"#46484B"],[3,10,"#3D312A"],[3,11,"#202020"],[4,0,"#D8C6A8"],[4,1,"#CDB48F"],[4,2,"#B8925F"],[4,3,"#C08A4E"],[4,4,"#8A7257"],[4,5,"#9A6A3E"],[4,6,"#8C6A4C"],[4,7,"#6E4E36"],[4,8,"#4A3426"],[4,9,"#3A3430"],[5,0,"#E6E8E6"],[5,1,"#DDD5C4"],[5,2,"#C9B79A"],[5,3,"#B8907E"],[5,4,"#6B5848"],[5,5,"#55585A"],[5,6,"#7E8B7B"],[5,7,"#24372F"],[5,8,"#121212"]],"stones":[[0,0,"#E6E5E2","비앙코 카라라"],[0,1,"#EEEBE5","칼라카타 골드"],[0,2,"#F0F0EE","스타투아리오"],[0,3,"#ECEBE8","아라베스카토"],[0,4,"#4A3527","엠페라도르 다크"],[0,5,"#1C1C1D","네로 마르퀴나"],[1,0,"#8D8A86","시멘트 그레이"],[1,1,"#E8E7E3","퓨어 화이트"],[1,2,"#ECEAE6","칼라카타 세라믹"],[1,3,"#CDBBA0","트래버틴"],[1,4,"#232322","오닉스 블랙"],[1,5,"#6E4430","코르텐 메탈"],[2,0,"#EEEDEA","퓨어 화이트"],[2,1,"#E3E1DC","클라우드 화이트"],[2,2,"#A3A19C","콘크리트 그레이"],[2,3,"#CFC2AE","샌드 베이지"],[2,4,"#F1F0EC","칼라카타 쿼츠"],[2,5,"#1D1D1E","스타라이트 블랙"],[3,0,"#1A1A1B","앱솔루트 블랙"],[3,1,"#5C5C5E","스틸 그레이"],[3,2,"#C9C7C3","비앙코 화강석"],[3,3,"#E2DDD5","테라조"],[3,4,"#EFEEEB","솔리드 화이트"],[3,5,"#B48C5C","오크 원목"]]}

const MODEL_SLUG: Record<string, string> = {
    Aliant: "aliant", Natural: "natural", "Color Trend": "color-trend", Metropolis: "metropolis", Infinity: "infinity",
    Karma: "karma", Beverly: "beverly", Bolgheri: "bolgheri", "Dolce Vita": "dolce-vita", Palio: "palio",
}

/* ---------- colour math ---------- */
type Lab = [number, number, number]
const hexToRgb = (h: string) => {
    const s = h.replace("#", "")
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)]
}
const lin = (c: number) => { c /= 255; return c > 0.04045 ? Math.pow((c + 0.055) / 1.055, 2.4) : c / 12.92 }
const hexToLab = (h: string): Lab => {
    const [r, g, b] = hexToRgb(h).map(lin)
    const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b
    const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883
    const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
    return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))]
}
const dE = (p: Lab, q: Lab) => Math.sqrt(0.7 * (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2)
const chroma = (l: Lab) => Math.hypot(l[1], l[2])
const hue = (l: Lab) => { const h = (Math.atan2(l[2], l[1]) * 180) / Math.PI; return h < 0 ? h + 360 : h }
const hueDiff = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d }
const shade = (hex: string, k: number) => {
    const [r, g, b] = hexToRgb(hex)
    const m = (c: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k)))
    return `rgb(${m(r)},${m(g)},${m(b)})`
}
const textOn = (hex: string) => (hexToLab(hex)[0] > 62 ? "#111" : "#fff")

/* ---------- colour vocabulary ---------- */
function family(l: Lab, wood = false): string {
    const [L] = l, C = chroma(l), h = hue(l)
    if (wood) return L > 70 ? "밝은 우드" : L > 45 ? "미디엄 우드" : "다크 우드"
    if (C < 5.5) return L > 90 ? "화이트" : L > 72 ? "라이트 그레이" : L > 45 ? "그레이" : L > 25 ? "차콜" : "블랙"
    if (h >= 110 && h < 200) return C > 14 ? "그린" : L > 60 ? "세이지" : "올리브 그린"
    if (h >= 200 && h < 300) return L < 35 ? "네이비" : C > 12 ? "블루" : "블루 그레이"
    if (h >= 300 || h < 35) return C > 22 ? (L < 35 ? "버건디" : "레드") : L > 60 ? "로즈 베이지" : "브라운"
    if (h < 70) return C > 30 ? "테라코타" : L > 84 ? "아이보리" : L > 60 ? "베이지" : "브라운"
    return C > 30 ? "머스터드" : L > 84 ? "아이보리" : L > 58 ? "그레이지" : C > 12 ? "올리브" : "토프"
}

/* ---------- catalog ---------- */
type Item = { id: string; name: string; sub: string; hex: string; lab: Lab; wood: boolean; kind: "door" | "top" | "wall" | "custom" }
const mk = (id: string, name: string, sub: string, hex: string, kind: Item["kind"], wood = false): Item => ({ id, name, sub, hex, lab: hexToLab(hex), wood, kind })

const OFFICIAL: Item[] = (DATA?.official || []).map((o, i) => mk("o" + i, o[0], o[2], o[1], o[3] === 2 ? "top" : "door", o[3] === 1))
const DOORS = OFFICIAL.filter((o) => o.kind === "door")
const TOPS = [
    ...OFFICIAL.filter((o) => o.kind === "top"),
    ...(KC?.stones || []).map((s) => mk(`s${s[0]}.${s[1]}`, s[3], "STOSA KOREA 상판", s[2], "top")),
]
const WALLS = [
    ["퓨어 화이트 페인트", "#F1F0EC"], ["웜 화이트 페인트", "#EEE8DC"], ["라임 플라스터", "#E3DDD2"], ["그레이지 페인트", "#CFC8BE"],
    ["스톤 그레이", "#B8B5AE"], ["마이크로시멘트", "#A7A39C"], ["세이지 페인트", "#BFC4B2"], ["더스티 블루", "#B4BFC6"],
    ["클레이 플라스터", "#C9AE97"], ["테라코타 타일", "#B97A5A"], ["딥 그린", "#3E4A40"], ["차콜 페인트", "#4B4B4A"],
].map(([n, h], i) => mk("w" + i, n, "벽 · 백스플래시", h, "wall"))

type Role = "base" | "upper" | "tall" | "top" | "wall"
const ROLES: { k: Role; t: string }[] = [
    { k: "base", t: "하부장" }, { k: "upper", t: "상부장" }, { k: "tall", t: "키큰장" }, { k: "top", t: "상판" }, { k: "wall", t: "벽" },
]
const ROLE_T: Record<Role, string> = { base: "하부장", upper: "상부장", tall: "키큰장", top: "상판", wall: "벽 · 백스플래시" }
const POOL: Record<Role, Item[]> = { base: DOORS, upper: DOORS, tall: DOORS, top: TOPS, wall: WALLS }
// how strongly two surfaces are seen together
const ADJ: [Role, Role, number][] = [
    ["base", "top", 1.0], ["upper", "base", 0.8], ["tall", "base", 0.75], ["upper", "wall", 0.8], ["top", "wall", 0.65],
    ["tall", "upper", 0.55], ["upper", "top", 0.5], ["tall", "wall", 0.45], ["tall", "top", 0.4], ["base", "wall", 0.4],
]

/* ---------- learned statistics ---------- */
type Scene = { model: string; img: string; c: Lab[]; w: number[] }
const SCENES: Scene[] = (DATA?.scenes || []).map(([model, img, p]) => {
    const cs = p.split(";").map((x) => x.split(",").map(Number))
    return { model, img, c: cs.map((v) => [v[0], v[1], v[2]] as Lab), w: cs.map((v) => v[3] / 100) }
})
const N = SCENES.length || 1
type Memb = { b1: Float32Array; i1: Int8Array; b2: Float32Array; P: number }
const membCache = new Map<string, Memb>()
function memb(hex: string, lab: Lab): Memb {
    const hit = membCache.get(hex)
    if (hit) return hit
    const b1 = new Float32Array(N), b2 = new Float32Array(N), i1 = new Int8Array(N)
    let P = 0
    SCENES.forEach((s, k) => {
        let v1 = 0, v2 = 0, j1 = -1
        s.c.forEach((c, j) => {
            const v = Math.exp(-((dE(lab, c) / 8) ** 2)) * Math.min(1, s.w[j] / 0.06)
            if (v > v1) { v2 = v1; v1 = v; j1 = j } else if (v > v2) v2 = v
        })
        b1[k] = v1; b2[k] = v2; i1[k] = j1; P += v1
    })
    const m = { b1, i1, b2, P }
    membCache.set(hex, m)
    return m
}
type PairStat = { co: number; lift: number; conf: number; n: number; data: number }
function pairStat(a: Item, b: Item): PairStat {
    const A = memb(a.hex, a.lab), B = memb(b.hex, b.lab)
    let co = 0, n = 0
    for (let k = 0; k < N; k++) {
        const v = A.i1[k] !== B.i1[k] ? A.b1[k] * B.b1[k] : Math.max(A.b1[k] * B.b2[k], A.b2[k] * B.b1[k])
        co += v
        if (v > 0.22) n++
    }
    const exp = (A.P * B.P) / N
    const lift = (co + 0.4) / (exp + 0.4)
    const conf = Math.min(1, Math.min(A.P, B.P) / 25)
    const raw = Math.max(5, Math.min(98, 52 + 34 * Math.log(lift)))
    const data = 50 + (raw - 50) * conf
    return { co, lift, conf, n, data }
}

/* ---------- harmony theory ---------- */
type Rel = "same" | "muddy" | "clash" | "complement" | "accent" | "wood" | "analog" | "contrast" | "undertone" | "soft"
function theory(a: Item, b: Item): { s: number; rel: Rel } {
    const p = a.lab, q = b.lab
    const d = dE(p, q), dL = Math.abs(p[0] - q[0])
    const c1 = chroma(p), c2 = chroma(q), h1 = hue(p), h2 = hue(q), dh = hueDiff(h1, h2)
    const n1 = c1 < 9 || a.wood, n2 = c2 < 9 || b.wood
    const mixed = (a.kind === "top") !== (b.kind === "top")
    let sL = d < 4 ? (mixed ? 72 : 84) : dL < 6 && d < 14 ? 56 : dL < 12 ? 70 : dL < 25 ? 82 : dL < 55 ? 93 : dL < 75 ? 87 : 80
    let sH: number
    if (c1 < 9 && c2 < 9) sH = Math.abs(p[2] - q[2]) < 6 ? 92 : 79
    else if (c1 < 9 || c2 < 9) {
        const ne = c1 < 9 ? p : q, ch = c1 < 9 ? h2 : h1
        const warmC = ch < 110 || ch > 330, warmN = ne[2] > 3
        sH = warmC === warmN ? 94 : 86
    } else sH = dh < 25 ? 92 : dh < 50 ? 82 : dh < 100 ? 63 : dh < 145 ? 71 : Math.min(c1, c2) < 20 ? 86 : 66
    const mx = Math.max(c1, c2), mn = Math.min(c1, c2)
    const sC = mx > 35 && mn > 25 ? 52 : mx > 22 && mn < 10 ? 93 : 82
    let s = 0.42 * sL + 0.4 * sH + 0.18 * sC
    if ((a.wood && c2 < 12) || (b.wood && c1 < 12)) s += 3
    let rel: Rel
    if (d < 4) rel = "same"
    else if (dL < 6 && d < 14) rel = "muddy"
    else if (!n1 && !n2 && c1 > 22 && c2 > 22 && dh > 50 && dh < 145) rel = "clash"
    else if (!n1 && !n2 && dh > 150) rel = "complement"
    else if ((c1 > 20 && c2 < 10) || (c2 > 20 && c1 < 10)) rel = "accent"
    else if (a.wood !== b.wood) rel = "wood"
    else if (!n1 && !n2 && dh < 40) rel = "analog"
    else if (dL > 42) rel = "contrast"
    else if (c1 < 9 && c2 < 9 && Math.abs(p[2] - q[2]) >= 6) rel = "undertone"
    else rel = "soft"
    return { s: Math.min(99, s), rel }
}

type Pair = { score: number; rel: Rel; stat: PairStat; th: number }
const pairCache = new Map<string, Pair>()
function pair(a: Item, b: Item): Pair {
    const key = a.hex < b.hex ? a.hex + b.hex + (a.wood ? 1 : 0) + (b.wood ? 1 : 0) : b.hex + a.hex + (b.wood ? 1 : 0) + (a.wood ? 1 : 0)
    const hit = pairCache.get(key)
    if (hit) return hit
    const t = theory(a, b)
    const st = pairStat(a, b)
    const wD = t.rel === "same" ? 0.15 : 0.2 + 0.3 * st.conf
    const score = (1 - wD) * t.s + wD * st.data
    const r = { score, rel: t.rel, stat: st, th: t.s }
    pairCache.set(key, r)
    return r
}

/* ---------- recommendation ---------- */
type Scheme = "balance" | "tone" | "contrast"
const SCHEMES: { k: Scheme; t: string; d: string }[] = [
    { k: "balance", t: "조화형", d: "데이터와 색채 이론 점수가 가장 높은 균형 잡힌 조합" },
    { k: "tone", t: "톤온톤", d: "같은 계열의 명도 차이로 차분하게 쌓는 조합" },
    { k: "contrast", t: "대비형", d: "명도 대비로 또렷한 포인트를 주는 조합" },
]
type Combo = Record<Role, Item>
const pop = (c: Item) => Math.min(1, memb(c.hex, c.lab).P / 60)
function bias(sc: Scheme, role: Role, c: Item, base: Item): number {
    if (c === base) return sc === "contrast" ? -10 : sc === "tone" ? 6 : 1
    const d = dE(c.lab, base.lab), dL = Math.abs(c.lab[0] - base.lab[0])
    const door = role === "base" || role === "upper" || role === "tall"
    const C = chroma(c.lab)
    // large surfaces stay calm unless the scheme asks for contrast; evidence from STOSA photos is a prior
    const prior = 8 * pop(c) - 4 - (C > 16 ? (C - 16) * (sc === "contrast" ? 0.3 : 0.6) : 0)
    return prior + schemeBias(sc, role, c, base, d, dL, door)
}
function schemeBias(sc: Scheme, role: Role, c: Item, base: Item, d: number, dL: number, door: boolean): number {
    if (sc === "tone") {
        if (door) return d < 4 ? 6 : d < 24 && dL < 22 ? 10 : dL > 35 ? -12 : 0
        return dL < 28 ? 4 : -4
    }
    if (sc === "contrast") {
        if (role === "upper" || role === "tall") return d < 4 ? -10 : dL > 35 ? 12 : chroma(c.lab) > 18 && chroma(base.lab) < 10 ? 7 : -2
        return 0
    }
    return d < 4 && door ? 1 : 0
}
function total(combo: Combo) {
    let s = 0, w = 0
    for (const [a, b, k] of ADJ) { s += pair(combo[a], combo[b]).score * k; w += k }
    return s / w
}
function recommend(base: Item, baseRole: Role, sc: Scheme, fixed: Partial<Combo>): Combo {
    const combo = { ...fixed, [baseRole]: base } as Combo
    const free = ROLES.map((r) => r.k).filter((r) => r !== baseRole && !fixed[r])
    const pool = (r: Role) => {
        const p = POOL[r]
        return (r === "base" || r === "upper" || r === "tall") && base.kind !== "top" && base.kind !== "wall" && !p.includes(base) ? [base, ...p] : p
    }
    for (const r of free) {
        let best = pool(r)[0], bs = -1e9
        for (const c of pool(r)) { const v = pair(base, c).score + bias(sc, r, c, base); if (v > bs) { bs = v; best = c } }
        combo[r] = best
    }
    for (let it = 0; it < 3; it++) {
        for (const r of free) {
            let best = combo[r], bs = -1e9
            for (const c of pool(r)) {
                let v = bias(sc, r, c, base) * 1.6
                for (const [a, b, k] of ADJ) {
                    if (a === r) v += pair(c, combo[b]).score * k
                    else if (b === r) v += pair(combo[a], c).score * k
                }
                if (v > bs) { bs = v; best = c }
            }
            combo[r] = best
        }
    }
    return combo
}
function alternatives(combo: Combo, role: Role, base: Item): { it: Item; s: number }[] {
    const p = (role === "base" || role === "upper" || role === "tall") && base.kind !== "top" && base.kind !== "wall" ? [base, ...POOL[role].filter((x) => x !== base)] : POOL[role]
    return p
        .map((c) => ({ it: c, s: total({ ...combo, [role]: c }) }))
        .sort((a, b) => b.s - a.s)
        .slice(0, 10)
}

/* ---------- language ---------- */
const hasBatchim = (w: string) => { const c = w.charCodeAt(w.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0 }
const iga = (w: string) => w + (hasBatchim(w) ? "이" : "가")
const wagwa = (w: string) => w + (hasBatchim(w) ? "과" : "와")
function feel(rel: Rel, a: Item, b: Item): string {
    const fa = family(a.lab, a.wood), fb = family(b.lab, b.wood)
    const lighter = a.lab[0] > b.lab[0] ? fa : fb, darker = a.lab[0] > b.lab[0] ? fb : fa
    const loud = chroma(a.lab) > chroma(b.lab) ? fa : fb, calm = chroma(a.lab) > chroma(b.lab) ? fb : fa
    switch (rel) {
        case "same": return "같은 색으로 이어져 경계가 사라지고, 하나의 덩어리처럼 조용하고 미니멀하게 보입니다."
        case "muddy": return "명도와 색이 애매하게 비슷해서 의도하지 않은 차이처럼 보일 수 있어요. 완전히 맞추거나 차이를 더 벌리는 쪽이 깔끔합니다."
        case "clash": return "두 색 모두 채도가 높고 방향이 달라 시선이 분산될 수 있어요. 한쪽을 톤다운하면 훨씬 세련돼집니다."
        case "complement": return "보색에 가까운 관계라 서로를 더 선명하게 밀어 주어, 생동감 있고 개성 있는 인상을 만듭니다."
        case "accent": return `차분한 ${iga(calm)} 바탕을 잡아 주어 ${iga(loud)} 과하지 않은 포인트로 또렷하게 살아납니다.`
        case "wood": {
            const other = a.wood ? b : a
            return other.lab[2] > 4
                ? "나무의 온기와 따뜻한 바탕색이 겹쳐 아늑하고 내추럴한 분위기를 만듭니다."
                : "차가운 무채색을 나무결이 부드럽게 데워 주어, 모던하면서도 따뜻한 균형이 생깁니다."
        }
        case "analog": return "같은 색 계열이 명도만 달리해 겹치므로, 깊이 있는 그러데이션처럼 자연스럽게 이어집니다."
        case "contrast": return `밝은 ${wagwa(lighter)} 어두운 ${darker}의 명도 대비가 공간에 또렷한 리듬과 무게중심을 만듭니다.`
        case "undertone": return "같은 무채색이라도 따뜻한 쪽과 차가운 쪽이 섞여 있어, 조명에 따라 미묘한 온도 차이가 느껴집니다."
        default: return "명도 차이가 적당해 층은 분명히 나뉘면서도 편안하고 정돈된 인상을 줍니다."
    }
}
function mood(combo: Combo) {
    const parts: [Item, number][] = [[combo.base, 1], [combo.upper, 1], [combo.tall, 0.8], [combo.top, 0.9], [combo.wall, 0.6]]
    const W = parts.reduce((s, p) => s + p[1], 0)
    const L = parts.reduce((s, [it, w]) => s + it.lab[0] * w, 0) / W
    const C = parts.reduce((s, [it, w]) => s + chroma(it.lab) * w, 0) / W
    const warm = parts.reduce((s, [it, w]) => s + (it.lab[2] > 6 || it.wood ? 1 : it.lab[2] < 0 ? -1 : 0) * w, 0) / W
    const Ls = parts.map((p) => p[0].lab[0])
    const range = Math.max(...Ls) - Math.min(...Ls)
    const wood = parts.some((p) => p[0].wood)
    const accent = parts.some((p) => chroma(p[0].lab) > 20)
    const tags: string[] = []
    tags.push(L > 76 ? "밝고 정갈한" : L < 44 ? "깊고 묵직한" : "차분한 중간 톤")
    if (warm > 0.35) tags.push("따뜻한")
    else if (warm < -0.15) tags.push("쿨 모던")
    if (wood) tags.push("내추럴")
    if (range > 55) tags.push("선명한 대비")
    else if (range < 22) tags.push("톤온톤 미니멀")
    if (accent) tags.push("개성 있는 포인트")
    if (L < 48 && (wood || warm > 0.2)) tags.push("라운지 같은 고급스러움")
    if (C < 6 && range < 40) tags.push("갤러리처럼 절제된")
    const line =
        L > 76 ? (wood ? "빛이 많이 도는 밝은 바탕에 나무가 온기를 더해, 오래 머물고 싶은 스칸디나비안 무드입니다."
            : "밝은 면이 넓어 공간이 넓어 보이고, 정돈된 갤러리 같은 인상을 줍니다.")
            : L < 44 ? (accent ? "어두운 바탕 위에 색이 깊게 가라앉아, 호텔 라운지처럼 묵직하고 드라마틱합니다."
                : "짙은 색이 공간을 감싸 안정감이 크고, 조명 아래에서 고급스러운 깊이가 살아납니다.")
                : range > 50 ? "밝고 어두운 면이 분명하게 나뉘어 모던하고 그래픽적인 리듬이 느껴집니다."
                    : "명도가 고르게 이어져 차분하고 편안한, 매일 쓰기 좋은 주방입니다."
    return { tags: tags.slice(0, 4), line }
}
// display scale: spreads the useful 60–90 band of raw scores over the meter
const disp = (r: number) => Math.round(Math.max(0, Math.min(98, r < 60 ? r : 60 + (r - 60) * 1.45)))
const grade = (s: number) => (s >= 88 ? "탁월한 조합" : s >= 81 ? "아주 좋은 조합" : s >= 73 ? "좋은 조합" : s >= 64 ? "무난한 조합" : "실험적인 조합")

/* ---------- picker groups ---------- */
const GROUPS = ["우드 · 브라운", "화이트 · 아이보리", "베이지 · 그레이지", "그레이 · 블랙", "그린 · 블루", "레드 · 옐로"]
function groupOf(o: Item): number {
    const [L] = o.lab, C = chroma(o.lab), h = hue(o.lab)
    if (o.wood) return 0
    if (C >= 6 && h >= 110 && h < 300) return 4
    if (C >= 18) return 5
    if (L > 84) return 1
    if (L < 58 && o.lab[2] > 4) return 0
    if (o.lab[2] > 4 && C >= 4.5) return 2
    return 3
}
const PICK = [...OFFICIAL]
const PICK_GROUPS = GROUPS.map((_, g) => PICK.filter((o) => groupOf(o) === g).sort((a, b) => b.lab[0] - a.lab[0]))

/* ---------- apply to studio ---------- */
function nearestDoor(it: Item): string {
    let best = "", bd = 1e9
    for (const [m, s, hex] of KC?.doors || []) {
        if (it.wood !== (m === 4)) continue
        const d = dE(it.lab, hexToLab(hex))
        if (d < bd) { bd = d; best = `${m}.${s}` }
    }
    return best
}
function nearestStone(it: Item): string {
    if (it.id.startsWith("s")) return it.id.slice(1)
    let best = "", bd = 1e9
    for (const [g, i, hex] of KC?.stones || []) {
        const d = dE(it.lab, hexToLab(hex))
        if (d < bd) { bd = d; best = `${g}.${i}` }
    }
    return best
}

/* ---------- mockup ---------- */
function Mockup({ c, active, onPick }: { c: Combo; active: Role | null; onPick: (r: Role) => void }) {
    const ring = (r: Role) => (active === r ? { stroke: "#111", strokeWidth: 3 } : { stroke: "none" })
    const door = (x: number, y: number, w: number, h: number, hex: string, key: string, grooveTop = true) => (
        <g key={key}>
            <rect x={x} y={y} width={w} height={h} fill={hex} />
            <rect x={x} y={y} width={w} height={h} fill="url(#ch-sheen)" />
            {grooveTop && <rect x={x} y={y} width={w} height={3} fill={shade(hex, -0.22)} />}
            <rect x={x + w - 1} y={y} width={1.5} height={h} fill={shade(hex, -0.28)} />
        </g>
    )
    const W = 800
    return (
        <svg viewBox={`0 0 ${W} 470`} style={{ width: "100%", height: "auto", display: "block" }} role="img" aria-label="추천 조합 주방 미리보기">
            <defs>
                <linearGradient id="ch-sheen" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#fff" stopOpacity="0.10" />
                    <stop offset="0.55" stopColor="#fff" stopOpacity="0" />
                    <stop offset="1" stopColor="#000" stopOpacity="0.08" />
                </linearGradient>
                <linearGradient id="ch-wall" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#fff" stopOpacity="0.08" />
                    <stop offset="1" stopColor="#000" stopOpacity="0.06" />
                </linearGradient>
                <linearGradient id="ch-floor" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#CFC6BA" />
                    <stop offset="1" stopColor="#B9AEA0" />
                </linearGradient>
                <radialGradient id="ch-light" cx="0.62" cy="0.1" r="0.8">
                    <stop offset="0" stopColor="#fff" stopOpacity="0.16" />
                    <stop offset="1" stopColor="#fff" stopOpacity="0" />
                </radialGradient>
            </defs>
            {/* wall */}
            <g onClick={() => onPick("wall")} style={{ cursor: "pointer" }}>
                <rect x="0" y="0" width={W} height="420" fill={c.wall.hex} />
                <rect x="0" y="0" width={W} height="420" fill="url(#ch-wall)" />
                <rect x="1.5" y="1.5" width={W - 3} height="417" fill="none" {...ring("wall")} />
            </g>
            <rect x="0" y="420" width={W} height="50" fill="url(#ch-floor)" />
            {/* tall unit */}
            <g onClick={() => onPick("tall")} style={{ cursor: "pointer" }}>
                {door(48, 34, 84, 200, c.tall.hex, "t1")}
                {door(134, 34, 84, 200, c.tall.hex, "t2")}
                {door(48, 236, 84, 176, c.tall.hex, "t3")}
                {door(134, 236, 84, 176, c.tall.hex, "t4")}
                <rect x="48" y="412" width="170" height="8" fill={shade(c.tall.hex, -0.45)} />
                <rect x="46.5" y="32.5" width="173" height="389" fill="none" {...ring("tall")} />
            </g>
            {/* upper */}
            <g onClick={() => onPick("upper")} style={{ cursor: "pointer" }}>
                {[0, 1, 2, 3, 4].map((i) => door(250 + i * 102, 58, 100, 128, c.upper.hex, "u" + i, false))}
                <rect x="250" y="186" width="508" height="4" fill={shade(c.upper.hex, -0.35)} />
                <rect x="248.5" y="56.5" width="511" height="135" fill="none" {...ring("upper")} />
            </g>
            {/* countertop */}
            <g onClick={() => onPick("top")} style={{ cursor: "pointer" }}>
                <rect x="240" y="276" width="530" height="16" fill={c.top.hex} />
                <rect x="240" y="276" width="530" height="3" fill={shade(c.top.hex, 0.25)} />
                <rect x="240" y="289" width="530" height="3" fill={shade(c.top.hex, -0.2)} />
                <rect x="238.5" y="274.5" width="533" height="19" fill="none" {...ring("top")} />
            </g>
            {/* tap */}
            <path d="M560 276 v-34 q0 -12 12 -12 h14" fill="none" stroke="#8D8A86" strokeWidth="4" strokeLinecap="round" />
            {/* base */}
            <g onClick={() => onPick("base")} style={{ cursor: "pointer" }}>
                {[0, 1, 2, 3, 4].map((i) => (
                    <g key={"b" + i}>
                        {door(244 + i * 105, 294, 103, 38, c.base.hex, "bt" + i)}
                        {door(244 + i * 105, 334, 103, 78, c.base.hex, "bb" + i)}
                    </g>
                ))}
                <rect x="244" y="412" width="523" height="8" fill={shade(c.base.hex, -0.45)} />
                <rect x="242.5" y="292.5" width="526" height="129" fill="none" {...ring("base")} />
            </g>
            <rect x="0" y="0" width={W} height="470" fill="url(#ch-light)" pointerEvents="none" />
        </svg>
    )
}

/* ---------- UI ---------- */
function Ring({ v, size = 86 }: { v: number; size?: number }) {
    const r = size / 2 - 5, C = 2 * Math.PI * r
    return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(0,0,0,0.08)" strokeWidth="3" />
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#111" strokeWidth="3" strokeLinecap="round"
                strokeDasharray={`${(C * v) / 100} ${C}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: "stroke-dasharray .8s cubic-bezier(.22,1,.36,1)" }} />
            <text x="50%" y="52%" textAnchor="middle" dominantBaseline="middle" fontSize={size * 0.3} fontWeight={600} fill="#111" fontFamily={FONT}>{Math.round(v)}</text>
        </svg>
    )
}

/**
 * @framerSupportedLayoutWidth any
 * @framerSupportedLayoutHeight auto
 */
export default function ColorHarmony(props) {
    const { title = "어울리는 색, 데이터로 고르다", eyebrow = "COLOR HARMONY", accent = "#111" } = props
    const wrap = useRef<HTMLDivElement>(null)
    const [w, setW] = useState(1200)
    const [group, setGroup] = useState(0)
    const [base, setBase] = useState<Item>(() => OFFICIAL.find((o) => o.name === "Caffe") || OFFICIAL[0])
    const [baseRole, setBaseRole] = useState<Role>("base")
    const [scheme, setScheme] = useState<Scheme>("balance")
    const [over, setOver] = useState<Partial<Combo>>({})
    const [active, setActive] = useState<Role | null>(null)
    const [custom, setCustom] = useState("#7A5C45")
    const [applied, setApplied] = useState(false)
    const narrow = w < 900
    const phone = w < 560

    useEffect(() => {
        const el = wrap.current
        if (!el) return
        const ro = new ResizeObserver(() => setW(el.clientWidth))
        ro.observe(el)
        setW(el.clientWidth)
        return () => ro.disconnect()
    }, [])

    const combo = useMemo(() => recommend(base, baseRole, scheme, over), [base, baseRole, scheme, over])
    const score = useMemo(() => disp(total(combo)), [combo])
    const md = useMemo(() => mood(combo), [combo])
    const alts = useMemo(() => (active ? alternatives(combo, active, base) : []), [active, combo, base])
    const pairs = useMemo(() => {
        const list: [Role, Role][] = [[baseRole, baseRole === "top" ? "base" : "top"], [baseRole === "upper" ? "base" : "upper", baseRole === "upper" ? "upper" : baseRole], ["tall", baseRole === "tall" ? "base" : baseRole], ["upper", "wall"]]
        const seen = new Set<string>()
        return list.filter(([a, b]) => {
            if (a === b) return false
            const k = [a, b].sort().join()
            if (seen.has(k)) return false
            seen.add(k)
            return true
        }).map(([a, b]) => ({ a, b, p: pair(combo[a], combo[b]) }))
    }, [combo, baseRole])
    const examples = useMemo(() => {
        const roles: [Role, number][] = [["base", 1], ["upper", 0.8], ["tall", 0.7], ["top", 0.9]]
        const ms = roles.map(([r, k]) => [memb(combo[r].hex, combo[r].lab), k] as [Memb, number])
        return SCENES.map((s, i) => ({ s, v: ms.reduce((acc, [m, k]) => acc + m.b1[i] * k, 0) }))
            .filter((x) => x.s.img)
            .sort((a, b) => b.v - a.v)
            .filter((x, i, arr) => arr.findIndex((y) => y.s.model === x.s.model) === i)
            .slice(0, 3)
    }, [combo])
    const support = useMemo(() => {
        const A = memb(combo.base.hex, combo.base.lab)
        const others = (["upper", "tall", "top"] as Role[]).map((r) => memb(combo[r].hex, combo[r].lab))
        let n = 0
        for (let k = 0; k < N; k++) if (A.b1[k] > 0.35 && others.some((o) => o.b1[k] > 0.35 && o.i1[k] !== A.i1[k])) n++
        return n
    }, [combo])

    const pickBase = (it: Item) => { setBase(it); setOver({}); setActive(null); setApplied(false); if (it.kind === "top") setBaseRole("top") ; else if (baseRole === "top") setBaseRole("base") }
    const pickRole = (r: Role) => { setBaseRole(r); setOver({}); setActive(null); setApplied(false) }
    const choose = (r: Role, it: Item) => { if (r === baseRole) { setBase(it); setOver({}) } else setOver((o) => ({ ...o, [r]: it })); setApplied(false) }

    const apply = () => {
        if (typeof window === "undefined") return
        const detail = {
            d: nearestDoor(combo.base), u: nearestDoor(combo.upper), t: nearestDoor(combo.tall), s: nearestStone(combo.top),
        }
        const q = new URLSearchParams(window.location.search)
        Object.entries(detail).forEach(([k, v]) => v && q.set(k, v))
        window.history.replaceState(null, "", window.location.pathname + "?" + q.toString() + window.location.hash)
        window.dispatchEvent(new CustomEvent("stosa:design", { detail }))
        setApplied(true)
        const el = document.querySelector(".stosa-kc") as HTMLElement | null
        const y = el ? el.getBoundingClientRect().top + window.scrollY - 80 : 0
        window.scrollTo({ top: Math.max(0, y), behavior: "smooth" })
    }

    const pad = phone ? 20 : narrow ? 32 : 40
    const lab11 = { fontSize: 11, letterSpacing: "0.16em", textTransform: "uppercase" as const, color: "#8A8A8A" }
    const pill = (on: boolean) => ({
        height: 34, padding: "0 14px", borderRadius: 999, cursor: "pointer", fontSize: 13, whiteSpace: "nowrap" as const, fontFamily: FONT,
        border: on ? `1px solid ${accent}` : "1px solid rgba(0,0,0,0.12)", background: on ? accent : "transparent", color: on ? "#fff" : "#222",
        transition: "all .25s ease",
    })
    const dot = (hex: string, s = 18, wood = false) => (
        <span style={{ width: s, height: s, borderRadius: 999, background: wood ? `repeating-linear-gradient(100deg, ${hex} 0 3px, ${shade(hex, -0.12)} 3px 5px)` : hex, boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.12)", flex: "0 0 auto", display: "inline-block" }} />
    )

    const picker = (
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
            <div>
                <div style={{ ...lab11, marginBottom: 12 }}>01 · 기준 색 고르기</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
                    {GROUPS.map((g, i) => (
                        <button key={g} onClick={() => setGroup(i)} style={pill(group === i)}>{g}</button>
                    ))}
                    <button onClick={() => setGroup(-1)} style={pill(group === -1)}>직접 선택</button>
                </div>
                {group >= 0 ? (
                    <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fill, minmax(${phone ? 40 : 44}px, 1fr))`, gap: 8 }}>
                        {PICK_GROUPS[group].map((o) => (
                            <button key={o.id} onClick={() => pickBase(o)} title={`${o.name} · ${o.sub}`} aria-label={o.name}
                                style={{ aspectRatio: "1", borderRadius: 999, cursor: "pointer", padding: 0, border: "none", position: "relative",
                                    background: o.wood ? `repeating-linear-gradient(100deg, ${o.hex} 0 4px, ${shade(o.hex, -0.06)} 4px 7px)` : o.hex,
                                    boxShadow: base.id === o.id ? `0 0 0 2px #fff, 0 0 0 3.5px ${accent}` : "inset 0 0 0 1px rgba(0,0,0,0.12)", transition: "box-shadow .2s" }} />
                        ))}
                    </div>
                ) : (
                    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                        <label style={{ width: 56, height: 56, borderRadius: 999, background: custom, boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.12)", cursor: "pointer", position: "relative", overflow: "hidden" }}>
                            <input type="color" value={custom} onChange={(e) => { setCustom(e.target.value); pickBase(mk("custom", "선택한 색", e.target.value.toUpperCase(), e.target.value, "custom")) }}
                                style={{ position: "absolute", inset: 0, opacity: 0, width: "100%", height: "100%", cursor: "pointer" }} />
                        </label>
                        <div style={{ fontSize: 13, color: "#555", lineHeight: 1.6 }}>원을 눌러 원하는 색을 고르세요.<br />가구·벽지·바닥재 색을 그대로 넣어 볼 수 있어요.</div>
                    </div>
                )}
                <div style={{ marginTop: 16, display: "flex", alignItems: "center", gap: 12 }}>
                    {dot(base.hex, 34, base.wood)}
                    <div>
                        <div style={{ fontSize: 16, fontWeight: 600 }}>{base.name}</div>
                        <div style={{ fontSize: 12, color: "#8A8A8A" }}>{family(base.lab, base.wood)} · {base.kind === "custom" ? base.sub : `STOSA ${base.sub}`}</div>
                    </div>
                </div>
            </div>
            <div>
                <div style={{ ...lab11, marginBottom: 12 }}>02 · 이 색을 어디에 쓸까요</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {ROLES.filter((r) => (base.kind === "top" ? r.k === "top" : r.k !== "top" && r.k !== "wall") || (base.kind === "custom" && r.k === "wall")).map((r) => (
                        <button key={r.k} onClick={() => pickRole(r.k)} style={pill(baseRole === r.k)}>{r.t}</button>
                    ))}
                </div>
            </div>
            <div>
                <div style={{ ...lab11, marginBottom: 12 }}>03 · 조합 스타일</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {SCHEMES.map((s) => (
                        <button key={s.k} onClick={() => { setScheme(s.k); setOver({}); setActive(null) }} style={pill(scheme === s.k)}>{s.t}</button>
                    ))}
                </div>
                <div style={{ fontSize: 12.5, color: "#777", marginTop: 10 }}>{SCHEMES.find((s) => s.k === scheme)?.d}</div>
            </div>
        </div>
    )

    const stage = (
        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
            <div style={{ position: "relative", borderRadius: 4, overflow: "hidden", background: "#EEE" }}>
                <Mockup c={combo} active={active} onPick={(r) => setActive((a) => (a === r ? null : r))} />
                <div style={{ position: "absolute", left: phone ? 10 : 16, top: phone ? 10 : 14, display: "flex", alignItems: "center", gap: 10, background: "rgba(255,255,255,0.86)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", borderRadius: 999, padding: phone ? "4px 12px 4px 4px" : "6px 16px 6px 6px" }}>
                    <Ring v={score} size={phone ? 40 : 52} />
                    <div>
                        <div style={{ fontSize: phone ? 12 : 13, fontWeight: 600 }}>{grade(score)}</div>
                        <div style={{ fontSize: 11, color: "#777" }}>조합 점수 / 100</div>
                    </div>
                </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: phone ? "repeat(2, 1fr)" : "repeat(5, 1fr)", gap: 8 }}>
                {ROLES.map((r) => {
                    const it = combo[r.k]
                    const on = active === r.k
                    return (
                        <button key={r.k} onClick={() => setActive(on ? null : r.k)}
                            style={{ textAlign: "left", padding: 10, borderRadius: 4, cursor: "pointer", fontFamily: FONT, background: on ? "#F4F3F1" : "#fff", border: on ? `1px solid ${accent}` : "1px solid rgba(0,0,0,0.1)", display: "flex", flexDirection: "column", gap: 8, transition: "all .2s" }}>
                            <span style={{ height: 34, borderRadius: 2, background: it.wood ? `repeating-linear-gradient(100deg, ${it.hex} 0 4px, ${shade(it.hex, -0.1)} 4px 7px)` : it.hex, boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.1)" }} />
                            <span style={{ fontSize: 11, color: "#8A8A8A" }}>{r.t}{r.k === baseRole ? " · 기준" : ""}</span>
                            <span style={{ fontSize: 13, fontWeight: 600, color: "#111", lineHeight: 1.3, minHeight: 34 }}>{it.name}</span>
                            <span style={{ fontSize: 11, color: "#999", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.kind === "wall" ? "추천 벽 컬러" : it.kind === "custom" ? it.sub : it.sub}</span>
                        </button>
                    )
                })}
            </div>
            {active && (
                <div style={{ border: "1px solid rgba(0,0,0,0.1)", borderRadius: 4, padding: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10, fontSize: 13 }}>
                        <span><b>{ROLE_T[active]}</b> 다른 후보 — 바꾸면 점수가 바로 바뀝니다</span>
                        <button onClick={() => setActive(null)} style={{ border: "none", background: "none", cursor: "pointer", color: "#777", fontSize: 13 }}>닫기</button>
                    </div>
                    <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4 }}>
                        {alts.map(({ it, s }) => {
                            const on = combo[active].id === it.id
                            return (
                                <button key={it.id} onClick={() => choose(active, it)}
                                    style={{ flex: "0 0 auto", width: 104, padding: 8, borderRadius: 4, cursor: "pointer", fontFamily: FONT, textAlign: "left", background: "#fff", border: on ? `1px solid ${accent}` : "1px solid rgba(0,0,0,0.08)" }}>
                                    <span style={{ display: "block", height: 40, borderRadius: 2, background: it.wood ? `repeating-linear-gradient(100deg, ${it.hex} 0 4px, ${shade(it.hex, -0.1)} 4px 7px)` : it.hex, boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.1)" }} />
                                    <span style={{ display: "block", fontSize: 12, fontWeight: 600, marginTop: 6, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.name}</span>
                                    <span style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                                        <span style={{ flex: 1, height: 3, background: "rgba(0,0,0,0.08)", borderRadius: 2 }}><span style={{ display: "block", height: 3, width: `${disp(s)}%`, background: "#111", borderRadius: 2 }} /></span>
                                        <span style={{ fontSize: 11, color: "#555" }}>{disp(s)}</span>
                                    </span>
                                </button>
                            )
                        })}
                    </div>
                </div>
            )}
            {!active && <div style={{ fontSize: 12, color: "#999" }}>그림이나 카드를 누르면 그 자리의 다른 추천 색과 점수를 비교할 수 있어요.</div>}
        </div>
    )

    const why = (
        <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "1.1fr 1fr", gap: narrow ? 32 : 56, marginTop: narrow ? 40 : 56, paddingTop: narrow ? 32 : 44, borderTop: "1px solid rgba(0,0,0,0.1)" }}>
            <div>
                <div style={{ ...lab11, marginBottom: 14 }}>왜 어울릴까요</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
                    {md.tags.map((t) => <span key={t} style={{ fontSize: 12.5, padding: "6px 12px", borderRadius: 999, background: "#F2F1EF", color: "#333" }}>{t}</span>)}
                </div>
                <p style={{ fontSize: phone ? 16 : 18, lineHeight: 1.6, margin: "0 0 24px", color: "#111", letterSpacing: "-0.01em" }}>{md.line}</p>
                <div style={{ display: "flex", flexDirection: "column" }}>
                    {pairs.map(({ a, b, p }) => (
                        <div key={a + b} style={{ display: "flex", gap: 14, padding: "16px 0", borderTop: "1px solid rgba(0,0,0,0.07)" }}>
                            <span style={{ display: "flex", flex: "0 0 auto", marginTop: 2 }}>
                                {dot(combo[a].hex, 26, combo[a].wood)}
                                <span style={{ marginLeft: -8 }}>{dot(combo[b].hex, 26, combo[b].wood)}</span>
                            </span>
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline" }}>
                                    <span style={{ fontSize: 14, fontWeight: 600 }}>{ROLE_T[a]} × {ROLE_T[b]}</span>
                                    <span style={{ fontSize: 13, fontVariantNumeric: "tabular-nums", color: "#111" }}>{disp(p.score)}점</span>
                                </div>
                                <div style={{ height: 3, background: "rgba(0,0,0,0.07)", borderRadius: 2, margin: "8px 0 10px" }}>
                                    <div style={{ height: 3, width: `${disp(p.score)}%`, background: "#111", borderRadius: 2, transition: "width .6s cubic-bezier(.22,1,.36,1)" }} />
                                </div>
                                <div style={{ fontSize: 13.5, lineHeight: 1.65, color: "#444" }}>{feel(p.rel, combo[a], combo[b])}</div>
                                <div style={{ fontSize: 11.5, color: "#999", marginTop: 6 }}>
                                    색채 이론 {disp(p.th)}점
                                    {p.stat.n >= 3
                                        ? ` · STOSA 공식 사진 ${p.stat.n}장에서 함께 등장${p.stat.lift > 1.15 ? ` · 우연보다 ${p.stat.lift.toFixed(1)}배 자주` : ""}`
                                        : " · 공식 사진 속 사례가 적어 이론 점수 위주로 계산"}
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
            <div>
                <div style={{ ...lab11, marginBottom: 14 }}>실제 STOSA 주방에서</div>
                <p style={{ fontSize: 13.5, lineHeight: 1.65, color: "#555", margin: "0 0 16px" }}>
                    STOSA 공식 주방 사진 {N}장의 색 구성을 분석했습니다. 이 조합과 가까운 색이 함께 쓰인 사진은 {support}장입니다. 그중 가장 닮은 장면을 골랐어요.
                </p>
                <div style={{ display: "grid", gridTemplateColumns: phone ? "1fr 1fr" : "1fr 1fr", gap: 8 }}>
                    {examples.map(({ s }, i) => (
                        <a key={s.img} href={MODEL_SLUG[s.model] ? `/collection/${MODEL_SLUG[s.model]}` : "/collection"}
                            style={{ gridColumn: i === 0 ? "1 / -1" : "auto", position: "relative", display: "block", aspectRatio: i === 0 ? "16 / 9" : "4 / 3", overflow: "hidden", borderRadius: 2, background: "#EEE", textDecoration: "none" }}>
                            <img src={`https://framerusercontent.com/images/${s.img}?scale-down-to=1024`} alt={`STOSA ${s.model} 주방`} loading="lazy"
                                style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
                            <span style={{ position: "absolute", left: 10, bottom: 10, fontSize: 12, color: "#fff", padding: "5px 10px", borderRadius: 999, background: "rgba(0,0,0,0.38)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)" }}>{s.model} ↗</span>
                        </a>
                    ))}
                </div>
                <button onClick={apply} style={{ marginTop: 20, width: "100%", height: 50, borderRadius: 999, border: "none", background: accent, color: "#fff", fontSize: 14.5, cursor: "pointer", fontFamily: FONT }}>
                    {applied ? "디자인 스튜디오에 적용했어요 ↑" : "이 조합을 디자인 스튜디오에 적용하기 ↑"}
                </button>
                <div style={{ fontSize: 11.5, color: "#999", marginTop: 8, lineHeight: 1.6 }}>스튜디오에서는 가장 가까운 도어 마감과 상판으로 바뀝니다. 실제 색은 조명과 소재에 따라 달라 보일 수 있으니 쇼룸에서 샘플로 확인하세요.</div>
            </div>
        </div>
    )

    return (
        <div ref={wrap} style={{ width: "100%", boxSizing: "border-box", padding: `${phone ? 8 : 16}px ${pad}px 0`, fontFamily: FONT, color: "#111", background: "#fff" }}>
            <div style={{ display: "flex", flexDirection: narrow ? "column" : "row", justifyContent: "space-between", alignItems: narrow ? "flex-start" : "flex-end", gap: 16, marginBottom: narrow ? 28 : 44 }}>
                <div>
                    <div style={{ ...lab11, marginBottom: 14 }}>{eyebrow}</div>
                    <h2 style={{ fontSize: phone ? 26 : narrow ? 34 : 42, fontWeight: 500, letterSpacing: "-0.03em", lineHeight: 1.15, margin: 0 }}>{title}</h2>
                </div>
                <p style={{ fontSize: 14.5, lineHeight: 1.7, color: "#555", margin: 0, maxWidth: 440 }}>
                    한 가지 색을 고르면 STOSA 공식 주방 사진 {N}장과 공식 마감 {OFFICIAL.length}종을 분석한 데이터, 그리고 색채 이론으로 나머지 자리의 색을 추천하고 이유를 설명합니다.
                </p>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "minmax(300px, 380px) 1fr", gap: narrow ? 32 : 48, alignItems: "start" }}>
                {picker}
                {stage}
            </div>
            {why}
        </div>
    )
}

addPropertyControls(ColorHarmony, {
    eyebrow: { type: ControlType.String, title: "Eyebrow", defaultValue: "COLOR HARMONY" },
    title: { type: ControlType.String, title: "Title", defaultValue: "어울리는 색, 데이터로 고르다" },
    accent: { type: ControlType.Color, title: "Accent", defaultValue: "#111111" },
})
