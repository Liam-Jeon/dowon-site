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
    { k: "balance", t: "조화형", d: "실제 STOSA 주방에서 가장 많이 쓰이는, 실패 없는 조합" },
    { k: "tone", t: "톤온톤", d: "같은 계열 색을 밝기만 달리해 차분하게 쌓은 조합" },
    { k: "contrast", t: "대비형", d: "밝은 면과 어두운 면을 확실히 나눠 또렷한 조합" },
]
type Combo = Record<Role, Item>
const pop = (c: Item) => Math.min(1, memb(c.hex, c.lab).P / 60)
const isNeutral = (c: Item) => chroma(c.lab) < 9 && !c.wood
function sameFamily(a: Item, b: Item): boolean {
    if (a.wood || b.wood) return a.wood === b.wood || (Math.abs(a.lab[2] - b.lab[2]) < 10 && chroma(a.wood ? b.lab : a.lab) > 6 && hueDiff(hue(a.lab), hue(b.lab)) < 30)
    const ca = chroma(a.lab), cb = chroma(b.lab)
    if (ca < 7 && cb < 7) return Math.abs(a.lab[2] - b.lab[2]) < 7
    if (ca < 5 || cb < 5) return false
    return hueDiff(hue(a.lab), hue(b.lab)) < 32
}
function bias(sc: Scheme, role: Role, c: Item, base: Item): number {
    const d = dE(c.lab, base.lab), dL = Math.abs(c.lab[0] - base.lab[0])
    const door = role === "base" || role === "upper" || role === "tall"
    const C = chroma(c.lab)
    // large surfaces stay calm unless the scheme asks for contrast; evidence from STOSA photos is a prior
    const prior = 8 * pop(c) - 4 - (C > 16 ? (C - 16) * (sc === "contrast" ? 0.5 : 0.6) : 0)
    return prior + schemeBias(sc, role, c, base, d, dL, door)
}
// each style is a set of design rules, so the three styles give genuinely different kitchens
function schemeBias(sc: Scheme, role: Role, c: Item, base: Item, d: number, dL: number, door: boolean): number {
    const fam = sameFamily(c, base)
    const lighter = c.lab[0] - base.lab[0]
    if (sc === "tone") {
        // one colour family, stepped in lightness
        if (door) {
            if (!fam) return -40
            if (role === "upper") return d < 4 ? -22 : dL > 34 ? -24 : lighter > 4 ? 14 : 4
            return d < 4 ? 8 : dL > 28 ? -18 : 2
        }
        if (role === "top") return (fam || (isNeutral(c) && Math.abs(c.lab[2] - base.lab[2]) < 12) ? 6 : -26) + (dL < 6 ? -14 : dL > 40 ? -16 : 6)
        return (fam || isNeutral(c) ? 4 : -18) + (lighter > 0 ? 4 : lighter < -20 ? -18 : -6)
    }
    if (sc === "contrast") {
        // clear light/dark split between the runs and against the worktop
        if (role === "upper" || role === "tall") return d < 4 ? -40 : dL >= 38 ? 16 : dL >= 28 ? 2 : -34
        if (role === "base") return dL >= 30 ? 10 : -20
        if (role === "top") return dL >= 32 ? 14 : dL >= 22 ? -4 : -30
        return 0
    }
    // balance: proven, calm combinations; doors kept quiet, upper often matches or lightens
    if (door) return d < 4 ? 6 : C_quiet(c) + (lighter > 0 && lighter < 40 ? 3 : 0)
    if (role === "top") return dL >= 14 && dL <= 55 ? 4 : -6
    return c.lab[0] > 68 && chroma(c.lab) < 12 ? 6 : -6
}
const C_quiet = (c: Item) => (chroma(c.lab) > 14 ? -6 : 0)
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
const eul = (w: string) => w + (hasBatchim(w) ? "을" : "를")
const lightOf = (it: Item) => it.lab[0]
// one concrete, practical sentence per pair, written the way a kitchen designer would say it
function note(ra: Role, rb: Role, A: Item, B: Item, rel: Rel): string {
    const ta = ROLE_T[ra], tb = ROLE_T[rb]
    const dL = lightOf(A) - lightOf(B)
    const roles = [ra, rb].sort().join("|")
    if (rel === "same") {
        if (roles.includes("top")) return `${tb === "상판" ? ta : tb}과 상판을 같은 톤으로 맞춰 경계 없이 한 덩어리처럼 보입니다. 미니멀하지만 밋밋하지 않도록 손잡이나 조명으로 포인트를 주세요.`
        return `${wagwa(ta)} ${eul(tb)} 같은 색(${A.name})으로 맞췄습니다. 가구 라인이 하나로 이어져 공간이 정돈돼 보입니다.`
    }
    if (rel === "muddy") return `${wagwa(ta)} ${tb} 색이 비슷하지만 같지는 않아서, 시공 후 의도치 않은 차이처럼 보일 수 있어요. 같은 색으로 맞추거나 차이를 더 두는 걸 권합니다.`
    if (rel === "clash") return `${A.name}, ${B.name} 모두 색감이 강해 서로 부딪힙니다. 한쪽을 그레이나 우드로 바꾸면 훨씬 안정됩니다.`
    if (roles === "base|top" || roles === "top|upper" || roles === "tall|top") {
        const top = ra === "top" ? A : B, door = ra === "top" ? B : A
        const diff = lightOf(top) - lightOf(door)
        if (diff > 25) return `상판(${top.name})이 도어보다 밝아 작업대 라인이 또렷하게 드러나고 주방이 환해 보입니다. 밝은 상판은 커피·와인 얼룩만 바로 닦아 주면 됩니다.`
        if (diff < -25) return `상판(${top.name})이 도어보다 어두워 아래쪽에 무게가 잡힙니다. 생활 얼룩은 덜 보이지만, 물 자국은 비교적 잘 보이는 편이에요.`
        return `상판과 도어의 밝기가 비슷해 경계가 부드럽게 이어집니다. 차분하고 통일감 있는 연출이에요.`
    }
    if (roles === "base|upper") {
        const up = ra === "upper" ? A : B, lo = ra === "upper" ? B : A
        const d = lightOf(up) - lightOf(lo)
        if (d > 12) return `상부장을 하부장보다 밝게 두어 눈높이의 부피감이 줄고, 주방이 넓고 가벼워 보입니다. 가장 실패가 적은 배치예요.`
        if (d < -12) return `상부장이 하부장보다 어두워 시선이 위로 모입니다. 층고가 높거나 상부장이 짧은 주방에 잘 어울립니다.`
        return `상·하부장의 밝기가 비슷해 벽 전체가 하나의 면처럼 보입니다.`
    }
    if (roles === "tall|upper" || roles === "base|tall") {
        const other = ra === "tall" ? B : A
        return Math.abs(dL) > 15
            ? `키큰장을 ${ROLE_T[ra === "tall" ? rb : ra]}과 다른 색으로 두어 수납 벽이 하나의 큰 가구처럼 독립적으로 보입니다.`
            : `키큰장과 ${ROLE_T[ra === "tall" ? rb : ra]}의 톤이 비슷해 가전과 수납이 벽 속에 묻히듯 깔끔하게 정리됩니다.`
    }
    if (roles.includes("wall")) {
        const wall = ra === "wall" ? A : B, cab = ra === "wall" ? B : A
        const d = lightOf(wall) - lightOf(cab)
        if (d > 15) return `벽(${wall.name})이 상부장보다 밝아 수납장 윤곽이 또렷하게 살아납니다.`
        if (d < -15) return `벽이 상부장보다 어두워 밝은 가구가 앞으로 도드라져 보입니다. 간접 조명을 더하면 효과가 커집니다.`
        return `벽과 상부장 색이 비슷해 수납장이 벽에 묻혀 보입니다. 좁은 주방을 넓어 보이게 하는 방법이에요.`
    }
    if (rel === "wood") return `우드(${A.wood ? A.name : B.name})가 들어가 무채색 위주의 구성에 온기를 더합니다.`
    if (rel === "accent") return `${chroma(A.lab) > chroma(B.lab) ? A.name : B.name}처럼 색감 있는 마감은 한 곳에만 쓰고 나머지를 차분하게 받쳐 주는 게 오래 봐도 질리지 않습니다.`
    return Math.abs(dL) > 30 ? `${wagwa(ta)} ${tb}의 밝기 차이가 분명해 면이 또렷하게 나뉩니다.` : `${wagwa(ta)} ${tb}의 밝기 차이가 적당해 차분하게 어울립니다.`
}
// the overall idea of the kitchen, in one plain sentence
function summary(combo: Combo): { title: string; text: string } {
    const lo = lightOf(combo.base), up = lightOf(combo.upper), top = lightOf(combo.top)
    const doorsSame = dE(combo.base.lab, combo.upper.lab) < 4 && dE(combo.base.lab, combo.tall.lab) < 4
    const wood = [combo.base, combo.upper, combo.tall].some((x) => x.wood)
    const colour = [combo.base, combo.upper, combo.tall].find((x) => chroma(x.lab) > 16 && !x.wood)
    if (doorsSame) return { title: "도어 원 컬러", text: `모든 도어를 ${combo.base.name} 한 가지로 통일했습니다. 가구가 건축의 일부처럼 보이고, 변화는 상판(${combo.top.name})과 벽이 맡습니다.` }
    if (up - lo > 15) return { title: "위는 밝게, 아래는 어둡게", text: `하부장(${combo.base.name})으로 무게중심을 아래에 두고 상부장(${combo.upper.name})을 밝게 띄웠습니다. 천장이 높아 보이고 오래 봐도 편안한, 가장 기본이 되는 배치입니다.` }
    if (lo - up > 15) return { title: "밝은 하부, 어두운 상부", text: `상부장(${combo.upper.name})을 어둡게 잡아 시선을 위로 끌어올렸습니다. 개성이 분명한 구성이라 층고가 높은 공간에서 특히 좋습니다.` }
    if (colour) return { title: "컬러 포인트", text: `${colour.name} 한 가지를 포인트로 쓰고, 나머지는 차분한 색으로 받쳤습니다.` }
    if (wood) return { title: "우드와 무채색", text: `우드가 들어가 따뜻함을 더하고, 나머지는 무채색으로 정리했습니다.` }
    return { title: Math.abs(top - lo) > 25 ? "상판으로 대비" : "톤온톤", text: Math.abs(top - lo) > 25 ? `도어는 비슷한 톤으로 맞추고 상판(${combo.top.name})으로 대비를 줬습니다.` : `비슷한 밝기의 색을 겹쳐 차분하고 정돈된 인상을 만듭니다.` }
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

/* ---------- mockup: a small 3D kitchen seen from a raised three-quarter view ---------- */
type V3 = [number, number, number]
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm3 = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l] }
const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const MW = 1000, MH = 620
const CAM: V3 = [5.5, 2.05, 5.4]
const proj = (() => {
    const T: V3 = [2.25, 0.85, 0.7]
    const f = norm3(sub3(T, CAM)), r = norm3(cross3(f, [0, 1, 0])), u = cross3(r, f)
    const focal = MW * 0.98
    return (p: V3): [number, number] => {
        const d = sub3(p, CAM)
        const z = dot3(d, f)
        return [MW / 2 + (focal * dot3(d, r)) / z, MH / 2 - (focal * dot3(d, u)) / z + 10]
    }
})()
const poly = (pts: V3[]) => pts.map((p) => proj(p).map((v) => v.toFixed(1)).join(",")).join(" ")
// a point on a quad (a bottom-left, b bottom-right, c top-right, d top-left)
const onQuad = (q: V3[], s: number, t: number) => lerp3(lerp3(q[0], q[1], s), lerp3(q[3], q[2], s), t)
const seeded = (seed: string) => {
    let h = 2166136261
    for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
    return () => { h += 0x6d2b79f5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
type Box = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }
function boxFaces(b: Box) {
    const { x0, x1, y0, y1, z0, z1 } = b
    const out: { k: "front" | "top" | "right" | "left"; q: V3[] }[] = []
    if (CAM[2] > z1) out.push({ k: "front", q: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] })
    if (CAM[0] > x1) out.push({ k: "right", q: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]] })
    if (CAM[0] < x0) out.push({ k: "left", q: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]] })
    if (CAM[1] > y1) out.push({ k: "top", q: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]] })
    return out
}
const LIGHT: Record<string, number> = { front: 0, top: 0.1, right: -0.2, left: -0.12 }
const VEINY = /calacatta|statuario|marm|carrara|onice|onyx|invisible|patagonia|arabescato|taj|bianco|golden|oro|venato|emperador|엠페라도르|대리석|마블|테라조/i

function Surface({ q, it, face, grain, id }: { q: V3[]; it: Item; face: string; grain: "h" | "v" | "stone" | "none"; id: string }) {
    const fill = shade(it.hex, LIGHT[face] ?? 0)
    const rnd = seeded(it.id + id)
    const lines: React.ReactNode[] = []
    if (it.wood && grain !== "stone") {
        const n = face === "top" ? 26 : 34
        for (let i = 0; i < n; i++) {
            const t0 = (i + rnd() * 0.8) / n, amp = 0.004 + rnd() * 0.01, ph = rnd() * 6
            const pts: V3[] = []
            for (let k = 0; k <= 12; k++) {
                const s = k / 12, w = t0 + amp * Math.sin(ph + s * 7)
                pts.push(grain === "v" ? onQuad(q, w, s) : onQuad(q, s, w))
            }
            lines.push(<polyline key={i} points={poly(pts)} fill="none" stroke={shade(it.hex, rnd() > 0.5 ? -0.16 : 0.1)} strokeWidth={0.5 + rnd() * 0.9} strokeOpacity={0.35 + rnd() * 0.3} />)
        }
    }
    if (grain === "stone") {
        const strong = VEINY.test(it.name)
        const dark = it.lab[0] < 55
        const n = strong ? 7 : 3
        for (let i = 0; i < n; i++) {
            let s = rnd(), t = rnd(), a = rnd() * Math.PI
            const pts: V3[] = []
            for (let k = 0; k < 14; k++) {
                pts.push(onQuad(q, Math.min(1, Math.max(0, s)), Math.min(1, Math.max(0, t))))
                a += (rnd() - 0.5) * 0.9
                s += Math.cos(a) * 0.07
                t += Math.sin(a) * 0.12
            }
            lines.push(<polyline key={"v" + i} points={poly(pts)} fill="none" stroke={dark ? shade(it.hex, 0.45) : shade(it.hex, -0.38)}
                strokeWidth={strong ? 0.8 + rnd() * 1.6 : 0.6} strokeOpacity={strong ? 0.35 + rnd() * 0.3 : 0.18} strokeLinecap="round" />)
        }
    }
    return (
        <g>
            <polygon points={poly(q)} fill={fill} />
            {lines.length > 0 && <g clipPath={`url(#cp-${id})`}>{lines}</g>}
            {lines.length > 0 && <clipPath id={`cp-${id}`}><polygon points={poly(q)} /></clipPath>}
            {grain === "stone" && <polygon points={poly(q)} fill="#fff" filter="url(#ch-noise)" opacity={0.7} />}
            {face === "front" && <polygon points={poly(q)} fill="url(#ch-sheen)" />}
        </g>
    )
}
// door seams on a front quad: columns, plus optional horizontal splits (t values from the bottom)
function Seams({ q, cols, rows, hex }: { q: V3[]; cols: number; rows: number[]; hex: string }) {
    const st = shade(hex, -0.42)
    const out: React.ReactNode[] = []
    for (let i = 1; i < cols; i++) out.push(<line key={"c" + i} {...xy(onQuad(q, i / cols, 0), onQuad(q, i / cols, 1))} stroke={st} strokeWidth={1.1} strokeOpacity={0.75} />)
    rows.forEach((t, i) => out.push(<line key={"r" + i} {...xy(onQuad(q, 0, t), onQuad(q, 1, t))} stroke={st} strokeWidth={1.1} strokeOpacity={0.75} />))
    return <g>{out}</g>
}
const xy = (a: V3, b: V3) => { const p = proj(a), q = proj(b); return { x1: p[0], y1: p[1], x2: q[0], y2: q[1] } }

function Cabinet({ b, it, cols, rows = [], grainDir = "h", id, gola = false }: { b: Box; it: Item; cols: number; rows?: number[]; grainDir?: "h" | "v"; id: string; gola?: boolean }) {
    return (
        <g>
            {boxFaces(b).map(({ k, q }) => (
                <g key={k}>
                    <Surface q={q} it={it} face={k} grain={grainDir} id={id + k} />
                    {k === "front" && <Seams q={q} cols={cols} rows={rows} hex={it.hex} />}
                    {k === "front" && gola && <polygon points={poly([onQuad(q, 0, 0.93), onQuad(q, 1, 0.93), onQuad(q, 1, 0.97), onQuad(q, 0, 0.97)])} fill={shade(it.hex, -0.55)} opacity={0.85} />}
                </g>
            ))}
        </g>
    )
}
function Slab({ b, it, id }: { b: Box; it: Item; id: string }) {
    return (
        <g>
            {boxFaces(b).map(({ k, q }) => <Surface key={k} q={q} it={it} face={k} grain="stone" id={id + k} />)}
        </g>
    )
}
function Outline({ boxes }: { boxes: Box[] }) {
    return <g pointerEvents="none">{boxes.flatMap((b, i) => boxFaces(b).map(({ k, q }) => <polygon key={i + k} points={poly(q)} fill="rgba(255,255,255,0.08)" stroke="#111" strokeWidth={2.4} strokeLinejoin="round" />))}</g>
}

// layout (metres): back wall at z=0, left wall at x=0
const B_TALL: Box = { x0: 0, x1: 1.24, y0: 0.08, y1: 2.42, z0: 0, z1: 0.62 }
const B_BASE: Box = { x0: 1.24, x1: 4.7, y0: 0.1, y1: 0.86, z0: 0, z1: 0.6 }
const B_TOP: Box = { x0: 1.24, x1: 4.72, y0: 0.86, y1: 0.92, z0: 0, z1: 0.64 }
const B_UP: Box = { x0: 1.9, x1: 4.7, y0: 1.5, y1: 2.22, z0: 0, z1: 0.36 }
const B_ISL: Box = { x0: 1.45, x1: 3.95, y0: 0.1, y1: 0.86, z0: 1.75, z1: 2.65 }
const B_ITOP: Box = { x0: 1.42, x1: 3.98, y0: 0.86, y1: 0.92, z0: 1.72, z1: 2.68 }
const ROLE_BOX: Record<Role, Box[]> = { tall: [B_TALL], base: [B_BASE, B_ISL], top: [B_TOP, B_ITOP], upper: [B_UP], wall: [] }

function Mockup({ c, active, onPick }: { c: Combo; active: Role | null; onPick: (r: Role) => void }) {
    const wallQ: V3[] = [[0, 0, 0], [6.4, 0, 0], [6.4, 2.75, 0], [0, 2.75, 0]]
    const lwallQ: V3[] = [[0, 0, 4.8], [0, 0, 0], [0, 2.75, 0], [0, 2.75, 4.8]]
    const floorQ: V3[] = [[0, 0, 6], [7, 0, 6], [7, 0, 0], [0, 0, 0]]
    const pick = (r: Role) => ({ onClick: () => onPick(r), style: { cursor: "pointer" } })
    const planks = Array.from({ length: 34 }, (_, i) => i * 0.2)
    const ovenQ: V3[] = [[0.66, 0.92, 0.621], [1.2, 0.92, 0.621], [1.2, 1.46, 0.621], [0.66, 1.46, 0.621]]
    return (
        <svg viewBox={`0 0 ${MW} ${MH}`} style={{ width: "100%", height: "auto", display: "block" }} role="img" aria-label="추천 조합 주방 미리보기">
            <defs>
                <linearGradient id="ch-sheen" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#fff" stopOpacity="0.12" />
                    <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
                    <stop offset="1" stopColor="#000" stopOpacity="0.1" />
                </linearGradient>
                <linearGradient id="ch-led" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#FFF3DC" stopOpacity="0.55" />
                    <stop offset="1" stopColor="#FFF3DC" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="ch-wallshade" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0" stopColor="#000" stopOpacity="0.1" />
                    <stop offset="0.6" stopColor="#000" stopOpacity="0" />
                    <stop offset="1" stopColor="#000" stopOpacity="0.06" />
                </linearGradient>
                <radialGradient id="ch-window" cx="0.08" cy="0.2" r="0.9">
                    <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
                    <stop offset="0.6" stopColor="#fff" stopOpacity="0.04" />
                    <stop offset="1" stopColor="#000" stopOpacity="0.1" />
                </radialGradient>
                <filter id="ch-noise" x="0" y="0" width="100%" height="100%">
                    <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="4" />
                    <feColorMatrix type="saturate" values="0" />
                    <feComponentTransfer><feFuncA type="table" tableValues="0 0.1" /></feComponentTransfer>
                    <feComposite in2="SourceGraphic" operator="in" />
                </filter>
                <filter id="ch-blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9" /></filter>
                <filter id="ch-blur-s" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3" /></filter>
                <radialGradient id="ch-glow" cx="0.5" cy="0.5" r="0.5">
                    <stop offset="0" stopColor="#FFE9C2" stopOpacity="0.9" />
                    <stop offset="1" stopColor="#FFE9C2" stopOpacity="0" />
                </radialGradient>
            </defs>
            <rect width={MW} height={MH} fill="#E9E6E1" />
            {/* floor: light oak planks */}
            <polygon points={poly(floorQ)} fill="#CDBFAE" />
            {planks.map((x) => <line key={x} {...xy([x, 0, 0], [x, 0, 6])} stroke="#B3A390" strokeWidth={0.7} strokeOpacity={0.5} />)}
            <polygon points={poly(floorQ)} fill="#fff" filter="url(#ch-noise)" opacity={0.6} />
            {/* walls */}
            <g {...pick("wall")}>
                <polygon points={poly(wallQ)} fill={c.wall.hex} />
                <polygon points={poly(lwallQ)} fill={shade(c.wall.hex, -0.1)} />
                <polygon points={poly(wallQ)} fill="url(#ch-wallshade)" />
                {active === "wall" && <polygon points={poly(wallQ)} fill="none" stroke="#111" strokeWidth={2.4} />}
            </g>
            {/* contact shadows */}
            <polygon points={poly([[1.3, 0.001, 2.8], [4.15, 0.001, 2.8], [4.15, 0.001, 1.6], [1.3, 0.001, 1.6]])} fill="#000" opacity={0.28} filter="url(#ch-blur)" />
            <polygon points={poly([[0, 0.001, 0.8], [4.8, 0.001, 0.8], [4.8, 0.001, 0], [0, 0.001, 0]])} fill="#000" opacity={0.2} filter="url(#ch-blur)" />
            <polygon points={poly([[1.9, 1.3, 0.001], [4.7, 1.3, 0.001], [4.7, 1.5, 0.001], [1.9, 1.5, 0.001]])} fill="#000" opacity={0.22} filter="url(#ch-blur-s)" />
            {/* plinths */}
            <polygon points={poly([[1.24, 0, 0.54], [4.7, 0, 0.54], [4.7, 0.1, 0.54], [1.24, 0.1, 0.54]])} fill="#2B2926" />
            <polygon points={poly([[1.5, 0, 2.6], [3.9, 0, 2.6], [3.9, 0.1, 2.6], [1.5, 0.1, 2.6]])} fill="#2B2926" />
            <polygon points={poly([[3.9, 0, 2.6], [3.9, 0, 1.8], [3.9, 0.1, 1.8], [3.9, 0.1, 2.6]])} fill="#1E1C1A" />
            {/* tall unit with built-in oven */}
            <g {...pick("tall")}>
                <Cabinet b={B_TALL} it={c.tall} cols={2} rows={[0.36, 0.6]} grainDir="v" id="tall" />
                <polygon points={poly(ovenQ)} fill="#1B1B1C" />
                <polygon points={poly([onQuad(ovenQ, 0.08, 0.12), onQuad(ovenQ, 0.92, 0.12), onQuad(ovenQ, 0.92, 0.78), onQuad(ovenQ, 0.08, 0.78)])} fill="#2A2C2E" />
                <polygon points={poly([onQuad(ovenQ, 0.1, 0.5), onQuad(ovenQ, 0.5, 0.78), onQuad(ovenQ, 0.65, 0.78), onQuad(ovenQ, 0.25, 0.5)])} fill="#fff" opacity={0.07} />
                <line {...xy(onQuad(ovenQ, 0.1, 0.88), onQuad(ovenQ, 0.9, 0.88))} stroke="#9A9A9A" strokeWidth={1.5} />
            </g>
            {/* back run */}
            <g {...pick("base")}><Cabinet b={B_BASE} it={c.base} cols={6} rows={[0.62]} id="base" gola /></g>
            <polygon points={poly([[1.9, 0.921, 0.001], [4.7, 0.921, 0.001], [4.7, 1.5, 0.001], [1.9, 1.5, 0.001]])} fill="url(#ch-led)" pointerEvents="none" />
            <g {...pick("top")}><Slab b={B_TOP} it={c.top} id="top" /></g>
            {/* hob on the back top */}
            <polygon points={poly([[3.3, 0.922, 0.1], [4.05, 0.922, 0.1], [4.05, 0.922, 0.56], [3.3, 0.922, 0.56]])} fill="#141414" opacity={0.92} pointerEvents="none" />
            <g {...pick("upper")}><Cabinet b={B_UP} it={c.upper} cols={4} id="upper" /></g>
            {/* island */}
            <g {...pick("base")}><Cabinet b={B_ISL} it={c.base} cols={4} rows={[0.62]} id="isl" gola /></g>
            <g {...pick("top")}><Slab b={B_ITOP} it={c.top} id="itop" /></g>
            {/* tap + vase on the island */}
            <path d={(() => { const a = proj([2.75, 0.92, 1.85]), b = proj([2.75, 1.22, 1.85]), e = proj([2.75, 1.2, 2.02]); return `M${a[0]},${a[1]} L${b[0]},${b[1]} Q${b[0]},${b[1] - 8} ${e[0]},${e[1]}` })()} fill="none" stroke="#2A2A2A" strokeWidth={3.2} strokeLinecap="round" pointerEvents="none" />
            {(() => { const p = proj([3.55, 0.92, 2.3]), h = proj([3.55, 1.12, 2.3]); return <g pointerEvents="none"><ellipse cx={p[0]} cy={p[1] - 1} rx={10} ry={4} fill="#000" opacity={0.15} /><path d={`M${p[0] - 7},${p[1]} Q${p[0] - 11},${(p[1] + h[1]) / 2} ${p[0] - 4},${h[1]} L${p[0] + 4},${h[1]} Q${p[0] + 11},${(p[1] + h[1]) / 2} ${p[0] + 7},${p[1]} Z`} fill="#D9D4CB" /><path d={`M${p[0]},${h[1]} q-6,-22 -14,-30 M${p[0]},${h[1]} q4,-26 12,-34`} stroke="#6E7A5E" strokeWidth={1.4} fill="none" /></g> })()}
            {/* pendants */}
            {[2.15, 3.25].map((x) => {
                const top = proj([x, 2.75, 2.2]), lamp = proj([x, 1.78, 2.2])
                return (
                    <g key={x} pointerEvents="none">
                        <line x1={top[0]} y1={top[1]} x2={lamp[0]} y2={lamp[1]} stroke="#3A3A3A" strokeWidth={1} />
                        <circle cx={lamp[0]} cy={lamp[1] + 12} r={34} fill="url(#ch-glow)" opacity={0.6} />
                        <path d={`M${lamp[0] - 15},${lamp[1] + 13} Q${lamp[0]},${lamp[1] - 6} ${lamp[0] + 15},${lamp[1] + 13} Z`} fill="#2B2B2B" />
                        <ellipse cx={lamp[0]} cy={lamp[1] + 13} rx={15} ry={3} fill="#FFE7BA" />
                    </g>
                )
            })}
            {active && active !== "wall" && <Outline boxes={ROLE_BOX[active]} />}
            <rect width={MW} height={MH} fill="url(#ch-window)" pointerEvents="none" />
        </svg>
    )
}

/* ---------- photo kitchen: the Design Studio photograph re-materialised in WebGL ---------- */
const IMG_W = 2000
const IMG_H = 1283
type Stone = { name: string; type: number; base: string; vein: string; accent: string; amt: number; scale: number; polish: number }
// stone types: 0 marble, 1 quartz speckle, 2 concrete/ceramic, 3 granite, 4 terrazzo, 5 wood top
const STONE_GROUPS: { name: string; items: Stone[] }[] = [
    {
        name: "천연 대리석",
        items: [
            { name: "비앙코 카라라", type: 0, base: "#E6E5E2", vein: "#8E9296", accent: "#B9BCBE", amt: 0.55, scale: 1.2, polish: 0.5 },
            { name: "칼라카타 골드", type: 0, base: "#EEEBE5", vein: "#8C7C63", accent: "#C8B999", amt: 0.85, scale: 0.7, polish: 0.5 },
            { name: "스타투아리오", type: 0, base: "#F0F0EE", vein: "#5E6266", accent: "#A6A9AC", amt: 0.9, scale: 0.6, polish: 0.5 },
            { name: "아라베스카토", type: 0, base: "#ECEBE8", vein: "#4F5256", accent: "#8E9194", amt: 1.0, scale: 1.0, polish: 0.5 },
            { name: "엠페라도르 다크", type: 0, base: "#4A3527", vein: "#B99C7E", accent: "#2E2017", amt: 0.8, scale: 1.4, polish: 0.5 },
            { name: "네로 마르퀴나", type: 0, base: "#1C1C1D", vein: "#E2E2E0", accent: "#3A3A3B", amt: 0.6, scale: 0.9, polish: 0.55 },
        ],
    },
    {
        name: "세라믹",
        items: [
            { name: "시멘트 그레이", type: 2, base: "#8D8A86", vein: "#7A7773", accent: "#A19E99", amt: 0.5, scale: 1.0, polish: 0.0 },
            { name: "퓨어 화이트", type: 2, base: "#E8E7E3", vein: "#DCDAD5", accent: "#F2F1EE", amt: 0.25, scale: 1.0, polish: 0.15 },
            { name: "칼라카타 세라믹", type: 0, base: "#ECEAE6", vein: "#7E776C", accent: "#BDB6AA", amt: 0.75, scale: 0.8, polish: 0.15 },
            { name: "트래버틴", type: 2, base: "#CDBBA0", vein: "#A99271", accent: "#DDCFB9", amt: 0.8, scale: 2.2, polish: 0.0 },
            { name: "오닉스 블랙", type: 0, base: "#232322", vein: "#6E6A64", accent: "#3B3936", amt: 0.5, scale: 1.1, polish: 0.15 },
            { name: "코르텐 메탈", type: 2, base: "#6E4430", vein: "#4B2A1C", accent: "#8E5A3B", amt: 1.0, scale: 1.6, polish: 0.0 },
        ],
    },
    {
        name: "엔지니어드 스톤",
        items: [
            { name: "퓨어 화이트", type: 1, base: "#EEEDEA", vein: "#D7D5D0", accent: "#FFFFFF", amt: 0.2, scale: 1.0, polish: 0.35 },
            { name: "클라우드 화이트", type: 1, base: "#E3E1DC", vein: "#BDBAB3", accent: "#F6F5F2", amt: 0.5, scale: 1.0, polish: 0.35 },
            { name: "콘크리트 그레이", type: 1, base: "#A3A19C", vein: "#7E7C78", accent: "#C3C1BC", amt: 0.6, scale: 1.0, polish: 0.2 },
            { name: "샌드 베이지", type: 1, base: "#CFC2AE", vein: "#A89A84", accent: "#E5DCCD", amt: 0.6, scale: 1.0, polish: 0.3 },
            { name: "칼라카타 쿼츠", type: 0, base: "#F1F0EC", vein: "#9A938A", accent: "#CFC9C0", amt: 0.6, scale: 0.75, polish: 0.35 },
            { name: "스타라이트 블랙", type: 1, base: "#1D1D1E", vein: "#3A3A3C", accent: "#C9C9C9", amt: 0.8, scale: 1.0, polish: 0.4 },
        ],
    },
    {
        name: "화강석 · 기타",
        items: [
            { name: "앱솔루트 블랙", type: 3, base: "#1A1A1B", vein: "#2A2A2B", accent: "#3C3C3E", amt: 0.4, scale: 1.0, polish: 0.5 },
            { name: "스틸 그레이", type: 3, base: "#5C5C5E", vein: "#2A2A2C", accent: "#A9A9AA", amt: 1.0, scale: 1.0, polish: 0.45 },
            { name: "비앙코 화강석", type: 3, base: "#C9C7C3", vein: "#3E3D3D", accent: "#8F8D8A", amt: 1.0, scale: 1.0, polish: 0.4 },
            { name: "테라조", type: 4, base: "#E2DDD5", vein: "#8E8A84", accent: "#B88E73", amt: 1.0, scale: 1.0, polish: 0.15 },
            { name: "솔리드 화이트", type: 2, base: "#EFEEEB", vein: "#E6E5E1", accent: "#F7F6F4", amt: 0.1, scale: 1.0, polish: 0.1 },
            { name: "오크 원목", type: 5, base: "#B48C5C", vein: "#7E5B35", accent: "#C9A273", amt: 1.0, scale: 1.0, polish: 0.05 },
        ],
    },
]

/* ---------------- WebGL ---------------- */

const VS = `#version 300 es
in vec2 p; out vec2 vUv;
void main(){ vUv = vec2(p.x*0.5+0.5, 0.5-p.y*0.5); gl_Position = vec4(p,0.,1.); }`

const FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uPhoto, uMask, uShade;
uniform int uDoorMat, uTallMat, uUpMat; uniform vec3 uDoorA, uDoorB, uTallA, uTallB, uUpA, uUpB; uniform float uKeepUp;
uniform int uStoneType; uniform vec3 uSB, uSV, uSA; uniform vec3 uSP; // amt, scale, polish
uniform mat3 uHTop, uHFall, uHBack, uHFront, uHUp, uHTall; uniform vec4 uView; uniform float uZoom;
uniform float uMix; uniform vec3 uKeep; uniform vec3 uEnvTop, uEnvBot;
const vec2 RES = vec2(${IMG_W}.0, ${IMG_H}.0);
const vec3 LW = vec3(0.2126,0.7152,0.0722);
vec3 toLin(vec3 c){ return mix(c/12.92, pow((c+0.055)/1.055, vec3(2.4)), step(0.04045,c)); }
vec3 toSrgb(vec3 c){ c=max(c,0.); return mix(c*12.92, 1.055*pow(c,vec3(1./2.4))-0.055, step(0.0031308,c)); }
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<6;i++){ s+=a*vn(p); p=p*2.03+vec2(17.1,9.3); a*=.5; } return s; }
vec2 hom(mat3 H, vec2 px){ vec3 q = H*vec3(px,1.); return q.xy/q.z; }
float lum(vec3 c){ return dot(c,LW); }

// --- stone patterns in metres ---
vec3 stone(vec2 p){
  float sc = uSP.y; vec3 col = uSB;
  if(uStoneType==0){ // marble: domain-warped veins
    vec2 q = p*1.6/sc;
    float w = fbm(q*1.3 + vec2(fbm(q*2.1), fbm(q*2.1+5.2))*1.6);
    float band = abs(sin((q.x*0.9 + q.y*1.9 + w*4.2)*1.7));
    float vein = 1.0-smoothstep(0.0, 0.035+0.03*fbm(q*6.), band);
    float halo = 1.0-smoothstep(0.0, 0.32, band);
    float w2 = fbm(q*3.7+11.);
    float band2 = abs(sin((q.x*2.3 - q.y*1.2 + w2*5.)*2.1));
    float fine = (1.0-smoothstep(0.0,0.02,band2))*smoothstep(0.55,0.75,fbm(q*1.1+3.));
    col = mix(col, uSA, halo*0.35*uSP.x);
    col = mix(col, uSV, clamp(vein*uSP.x + fine*0.55*uSP.x, 0., 1.));
    col *= 0.97 + 0.06*fbm(p*40.);
  } else if(uStoneType==1){ // quartz: fine speckle + soft cloud
    float cl = fbm(p*2.2);
    col = mix(uSB, uSV, smoothstep(0.35,0.8,cl)*0.35*uSP.x);
    float s1 = vn(p*520.), s2 = vn(p*260.+7.);
    col = mix(col, uSV, step(0.86, s1)*0.6*uSP.x);
    col = mix(col, uSA, step(0.9, s2)*0.7*uSP.x);
  } else if(uStoneType==2){ // ceramic / concrete / travertine
    float cl = fbm(p*1.4/uSP.y);
    float st = fbm(vec2(p.x*0.6, p.y*9.)/uSP.y);
    col = mix(uSB, uSV, smoothstep(0.3,0.85,cl)*0.6*uSP.x);
    col = mix(col, uSA, smoothstep(0.55,0.8,st)*0.35*uSP.x);
    col *= 0.96 + 0.08*vn(p*300.);
  } else if(uStoneType==3){ // granite: multi-tone crystals
    float a = vn(p*180.), b = vn(p*95.+3.1), c = vn(p*240.+8.);
    col = uSB;
    col = mix(col, uSV, smoothstep(0.58,0.7,b)*uSP.x);
    col = mix(col, uSA, smoothstep(0.62,0.74,a)*0.9*uSP.x);
    col *= 0.9 + 0.2*c;
  } else if(uStoneType==4){ // terrazzo: chips
    vec2 g = p*22.; vec2 i = floor(g); float md = 9.; float id = 0.;
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 n=vec2(x,y); vec2 r=n+vec2(h21(i+n),h21(i+n+3.1))-fract(g);
      float d=dot(r,r); if(d<md){ md=d; id=h21(i+n+9.7);} }
    float chip = 1.0-smoothstep(0.06,0.09,md*(0.6+id));
    vec3 cc = id<0.45 ? uSV : (id<0.7 ? uSA : vec3(0.85,0.84,0.8));
    col = mix(uSB*(0.97+0.06*vn(p*200.)), cc, chip*step(0.25,id));
  } else { // oak worktop
    float n = fbm(vec2(p.x*1.5, p.y*18.));
    float r = sin((p.y*60. + n*9.)*1.);
    col = mix(uSB, uSV, (0.5+0.5*r)*0.5 + fbm(vec2(p.x*20., p.y*300.))*0.25);
  }
  return col;
}

// fade a procedural detail out as it approaches the pixel size (prevents shimmer, keeps it crisp when zoomed)
float aa(float f){ return 1.0 - smoothstep(0.35, 0.9, f); }

// fluted: half-round ribs lit from the window (left) and the skylight, with occlusion in the grooves
float flute(float u, float pitch){
  float x = u/pitch; float s = fract(x);
  float w = fwidth(x);
  float th = (s-0.5)*3.14159;
  vec3 n = vec3(sin(th), 0.0, cos(th));
  float dif = max(dot(n, normalize(vec3(-0.55, 0.0, 0.84))), 0.0);
  float sky = 0.5 + 0.5*n.z;
  float occ = 1.0 - 0.38*exp(-min(s, 1.0-s)*26.0);
  float prof = (0.42 + 0.46*dif + 0.18*sky)*occ;
  return mix(prof/0.86, 1.0, smoothstep(0.25, 0.8, w));
}

// wood veneer in panel metres: irregular streaky grain from stretched multi-scale noise (as sliced veneer
// reads at room distance), occasional dark grain lines, fine pores; each door is its own leaf
vec3 wood(vec2 m, vec3 a, vec3 b){
  float leaf = floor(m.x/0.6);
  vec2 q = vec2(m.x + leaf*0.173, m.y + leaf*1.37);
  float bend = fbm(vec2(q.x*0.9, q.y*0.18) + leaf*3.3)*0.35;
  float x = q.x + bend*0.12;
  float g1 = fbm(vec2(x*16.0, q.y*0.32));
  float mx = x*64.0 + g1*5.0;
  float g2 = (vn(vec2(mx, q.y*1.1)) - 0.5) * aa(fwidth(mx));
  float fx = x*240.0 + g1*14.0;
  float g3 = (vn(vec2(fx, q.y*3.5)) - 0.5) * aa(fwidth(fx));
  float lx = x*38.0 + g1*7.0;
  float ln = smoothstep(0.74, 0.86, vn(vec2(lx, q.y*0.45))) * aa(fwidth(lx)*3.0);
  float px2 = x*700.0;
  float pores = (vn(vec2(px2, q.y*40.0)) - 0.5) * aa(fwidth(px2));
  float t = clamp(0.56 + (g1-0.5)*1.05 + g2*0.42 + g3*0.22 + pores*0.10 - ln*0.22, 0.0, 1.0);
  return mix(b, a, t) * (0.97 + 0.05*fbm(vec2(q.x*0.8, q.y*0.2) + leaf*7.0));
}

// t = 0 at the top of the panel, 1 at the bottom; m = position on the panel in metres
vec3 finish(int mat, vec3 A, vec3 B, vec2 m, float E, float gap, vec3 env, float t){
  vec3 alb = A; float d = gap;
  if(mat==0){ d = gap*flute(m.x, 0.0105); }
  else if(mat==4){ alb = wood(m, A, B); }
  else if(mat==1 || mat==3){ float f = fwidth(m.x*420.0); alb *= 1.0 + (vn(m*420.0)-0.5)*0.025*aa(f); }
  vec3 c = alb*E*d;
  if(mat==1){ c += env*0.012; }
  else if(mat==3){ c *= 0.985; }
  else if(mat==4){ c += env*0.018; }
  else if(mat==2 || mat==5){
    // lacquer / glass: the room mirrored in the panel (ceiling at the top, floor at the bottom),
    // soft window reflections as vertical bands, Fresnel-weighted so pale colours stay pale
    float dark = 1.0 - 0.8*clamp(lum(alb)*1.5, 0., 1.);
    float k = (mat==5 ? 1.0 : 0.78) * dark;
    c *= mix(1.0, 0.84, k);
    vec3 room = mix(uEnvTop, uEnvBot, smoothstep(0.15, 0.95, t));
    room = mix(room, env, 0.45);
    float ph = fract(m.x*0.55 + 0.12);
    float band = smoothstep(0.0, 0.1, ph) * (1.0 - smoothstep(0.12, 0.34, ph));
    float win = band * (0.55 + 0.45*(1.0 - t));
    float fres = mix(0.035, 0.09, k);
    c += (room*fres + vec3(win)*0.11*k) * smoothstep(0.4, 0.9, gap);
    c += vec3(pow(1.0-clamp(t,0.,1.), 6.0)*0.05*k) * smoothstep(0.4, 0.9, gap);
  }
  return c;
}

void main(){
  vec2 uv = uView.xy + vUv*uView.zw;
  vec2 px = uv*RES;
  vec3 ph = toLin(texture(uPhoto, uv).rgb);
  if(uZoom > 1.01){ vec3 bl = toLin(textureLod(uPhoto, uv, 1.0).rgb); ph = max(ph + (ph-bl)*0.45*min(uZoom-1.0,1.0), 0.0); }
  vec3 m = texture(uMask, uv).rgb;
  vec3 sh = texture(uShade, uv).rgb*2.0;
  float L = lum(ph);
  vec3 refl = toLin(textureLod(uPhoto, uv, 5.5).rgb);
  vec3 c = ph;
  // doors (peninsula + upper + back run, already fluted in the photo)
  bool upper = px.y < 515. && px.x < 1040.;
  if(m.r>0.003 && ((upper && uKeepUp<0.5) || (!upper && uKeep.x<0.5))){
    float base = max(sh.r*0.6189, 1e-3); float det = L/base;
    float gap = mix(det, 1.0, smoothstep(0.62, 0.88, det));
    float t;
    if(upper) t = (px.y-278.)/233.;
    else if(px.x > 1015.) t = (px.y-690.)/210.;
    else { float y0 = 703. + (px.x-145.)*0.0734; float y1 = 985. + (px.x-145.)*0.2826; t = (px.y-y0)/(y1-y0); }
    vec2 pm = upper ? hom(uHUp, px) : (px.x > 1015. ? px*0.0042 : hom(uHFront, px));
    vec3 v = upper ? finish(uUpMat, uUpA, uUpB, pm, base/0.72, gap, refl, t)
                   : finish(uDoorMat, uDoorA, uDoorB, pm, base/0.72, gap, refl, t);
    c = mix(c, v, m.r);
  }
  if(m.g>0.003 && uKeep.y<0.5){
    float base = max(sh.g*0.2134, 1e-3); float det = L/base;
    float gap = mix(det, 1.0, smoothstep(0.55, 0.85, det));
    float t = (px.y-280.)/660.;
    vec3 v = finish(uTallMat, uTallA, uTallB, hom(uHTall, px), base/0.25, gap, refl, t);
    c = mix(c, v, m.g);
  }
  if(m.b>0.003 && uKeep.z<0.5){
    float base = max(sh.b*0.1574, 1e-3); float det = L/base;
    float gap = mix(det, 1.0, smoothstep(0.5, 0.8, det));
    vec2 sp; float topY = 686. + (px.x-139.)*(714.-686.)/(1016.-139.);
    if(px.x>689. && px.y > 742. + (px.x-690.)*(718.-742.)/(326.)) { vec2 f = hom(uHFall, px); sp = vec2(2.8 + f.y, f.x); }
    else if(px.y > topY) { sp = hom(uHTop, px); }
    else { sp = hom(uHBack, px) + vec2(5.3, 2.1); }
    vec3 alb = stone(sp);
    vec3 v = alb*(base/0.2)*gap + refl*uSP.z*0.07;
    c = mix(c, v, m.b);
  }
  c = mix(ph, c, uMix);
  o = vec4(toSrgb(c), 1.0);
}`

function hexLin(h: string): [number, number, number] {
    const n = parseInt(h.replace("#", ""), 16)
    const f = (v: number) => {
        v /= 255
        return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
    }
    return [f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)]
}

// homography mapping 4 image points to 4 plane points (column-major mat3 for GLSL)
function homography(src: number[][], dst: number[][]): number[] {
    const A: number[][] = []
    for (let i = 0; i < 4; i++) {
        const [x, y] = src[i], [u, v] = dst[i]
        A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u])
        A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v])
    }
    for (let c = 0; c < 8; c++) {
        let p = c
        for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r
        ;[A[c], A[p]] = [A[p], A[c]]
        for (let r = 0; r < 8; r++) {
            if (r === c) continue
            const k = A[r][c] / A[c][c]
            for (let j = c; j < 9; j++) A[r][j] -= k * A[c][j]
        }
    }
    const h = A.map((r, i) => r[8] / r[i])
    const [a, b, cc, d, e, f, g, hh] = h
    return [a, d, g, b, e, hh, cc, f, 1]
}

const H_TOP = homography([[139, 701], [690, 742], [1016, 716], [465, 675]], [[0, 0], [2.8, 0], [2.8, 1.0], [0, 1.0]])
const H_FALL = homography([[690, 742], [1016, 718], [1016, 1090], [690, 1139]], [[0, 0], [1.0, 0], [1.0, 0.9], [0, 0.9]])
const H_FRONT = homography([[145, 703], [690, 743], [690, 1139], [145, 985]], [[0, 0], [2.6, 0], [2.6, 0.9], [0, 0.9]])
const H_UP = homography([[432, 278], [1036, 317], [1036, 511], [432, 506]], [[0, 0], [2.4, 0], [2.4, 0.72], [0, 0.72]])
const H_TALL = homography([[1092, 309], [1521, 252], [1521, 978], [1092, 901]], [[0, 0], [1.8, 0], [1.8, 2.4], [0, 2.4]])
const H_BACK = homography([[137, 506], [1036, 511], [1036, 686], [137, 684]], [[0, 0], [3.3, 0], [3.3, 0.62], [0, 0.62]])

// what a glossy door "sees" in this room: the bright ceiling/skylight above, the grey floor below
const ENV_TOP = hexLin("#DCD9D4")
const ENV_BOT = hexLin("#55524F")


const PHOTO_URLS = [
    "https://framerusercontent.com/images/YUvfdQdYqevk9MQjlh9jJlFsa0M.jpg",
    "https://framerusercontent.com/images/PP1R6N7Q9mWnKjSXEQBDeuxjnU.png",
    "https://framerusercontent.com/images/7LCjNhnydOY0JIOJdtMvJCWTk.png",
]
const mixHex = (h: string, k: number) => {
    const [r, g, b] = hexToRgb(h)
    const m = (c: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k)))
    return "#" + [m(r), m(g), m(b)].map((v) => v.toString(16).padStart(2, "0")).join("")
}
function finishOf(it: Item): [number, string, string] {
    return it.wood ? [4, mixHex(it.hex, 0.03), mixHex(it.hex, it.lab[0] > 60 ? -0.14 : -0.24)] : [1, it.hex, it.hex]
}
function stoneOf(it: Item): Stone {
    if (/^s\d+\.\d+$/.test(it.id)) {
        const [g, i] = it.id.slice(1).split(".").map(Number)
        const s = STONE_GROUPS[g]?.items[i]
        if (s) return s
    }
    const L = it.lab[0]
    if (it.wood) return { name: it.name, type: 5, base: it.hex, vein: mixHex(it.hex, -0.35), accent: mixHex(it.hex, 0.12), amt: 1, scale: 1, polish: 0.05 }
    if (VEINY.test(it.name)) return { name: it.name, type: 0, base: it.hex, vein: L > 55 ? mixHex(it.hex, -0.5) : mixHex(it.hex, 0.55), accent: mixHex(it.hex, L > 55 ? -0.18 : 0.2), amt: 0.7, scale: 0.9, polish: 0.3 }
    return { name: it.name, type: 2, base: it.hex, vein: mixHex(it.hex, -0.1), accent: mixHex(it.hex, 0.08), amt: 0.5, scale: 1.2, polish: 0.1 }
}
// clickable regions in photo pixels
const REGIONS: { r: Role; pts: number[][] }[] = [
    { r: "upper", pts: [[432, 278], [1036, 317], [1036, 511], [432, 506]] },
    { r: "tall", pts: [[1092, 309], [1521, 252], [1521, 978], [1092, 901]] },
    { r: "top", pts: [[139, 690], [465, 668], [1016, 706], [1016, 1090], [690, 1139], [690, 742]] },
    { r: "base", pts: [[145, 703], [690, 743], [690, 1139], [145, 985]] },
    { r: "base", pts: [[1016, 690], [1090, 688], [1090, 900], [1016, 905]] },
]
function PhotoKitchen({ c, active, onPick, urls, onFail }: { c: Combo; active: Role | null; onPick: (r: Role) => void; urls: string[]; onFail: () => void }) {
    const cv = useRef<HTMLCanvasElement>(null)
    const ghost = useRef<HTMLCanvasElement>(null)
    const st = useRef<any>(null)
    const [ready, setReady] = useState(false)
    const [size, setSize] = useState(0)
    useEffect(() => {
        const el = cv.current
        if (!el) return
        const fit = () => {
            const dpr = Math.min(2, window.devicePixelRatio || 1)
            const tw = Math.min(IMG_W, Math.round(el.clientWidth * dpr))
            if (tw > 0 && el.width !== tw) { el.width = tw; el.height = Math.round((tw * IMG_H) / IMG_W); setSize(tw) }
        }
        const ro = new ResizeObserver(fit)
        ro.observe(el)
        fit()
        return () => ro.disconnect()
    }, [])
    useEffect(() => {
        const el = cv.current
        if (!el) return
        const gl = el.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false }) as WebGL2RenderingContext
        if (!gl) { onFail(); return }
        const sh = (t: number, s: string) => { const o = gl.createShader(t)!; gl.shaderSource(o, s); gl.compileShader(o); return o }
        const pr = gl.createProgram()!
        gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS))
        gl.bindAttribLocation(pr, 0, "p"); gl.linkProgram(pr)
        if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { onFail(); return }
        const buf = gl.createBuffer()
        gl.bindBuffer(gl.ARRAY_BUFFER, buf)
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
        let alive = true
        const load = (u: string) => new Promise<HTMLImageElement>((res, rej) => { const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => res(im); im.onerror = rej; im.src = u })
        Promise.all(urls.map(load)).then((ims) => {
            if (!alive) return
            gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
            ims.forEach((im, i) => {
                const t = gl.createTexture()
                gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t)
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im)
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
                if (i === 0) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR) }
                else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
            })
            gl.useProgram(pr)
            ;["uPhoto", "uMask", "uShade"].forEach((n, i) => gl.uniform1i(gl.getUniformLocation(pr, n), i))
            const M: [string, number[]][] = [["uHTop", H_TOP], ["uHFall", H_FALL], ["uHBack", H_BACK], ["uHFront", H_FRONT], ["uHUp", H_UP], ["uHTall", H_TALL]]
            M.forEach(([n, m]) => gl.uniformMatrix3fv(gl.getUniformLocation(pr, n), false, m))
            gl.uniform3fv(gl.getUniformLocation(pr, "uEnvTop"), ENV_TOP); gl.uniform3fv(gl.getUniformLocation(pr, "uEnvBot"), ENV_BOT)
            st.current = { gl, pr }
            setReady(true)
        }).catch(() => alive && onFail())
        return () => { alive = false }
    }, [urls.join("|")])
    useEffect(() => {
        const s = st.current, el = cv.current
        if (!s || !ready || !el) return
        // soft crossfade from the previous frame
        const g = ghost.current
        if (g && el.width) {
            g.width = el.width; g.height = el.height
            const x = g.getContext("2d")
            if (x) {
                x.drawImage(el, 0, 0)
                g.style.transition = "none"; g.style.opacity = "1"
                requestAnimationFrame(() => requestAnimationFrame(() => { g.style.transition = "opacity .6s cubic-bezier(.22,1,.36,1)"; g.style.opacity = "0" }))
            }
        }
        const { gl, pr } = s
        gl.viewport(0, 0, el.width, el.height)
        gl.useProgram(pr)
        const U = (n: string) => gl.getUniformLocation(pr, n)
        const set = (k: string, it: Item) => {
            const [m, a, b] = finishOf(it)
            gl.uniform1i(U(`u${k}Mat`), m); gl.uniform3fv(U(`u${k}A`), hexLin(a)); gl.uniform3fv(U(`u${k}B`), hexLin(b))
        }
        gl.uniform3fv(U("uKeep"), [0, 0, 0]); gl.uniform1f(U("uKeepUp"), 0)
        set("Door", c.base); set("Up", c.upper); set("Tall", c.tall)
        const sn = stoneOf(c.top)
        gl.uniform1i(U("uStoneType"), sn.type)
        gl.uniform3fv(U("uSB"), hexLin(sn.base)); gl.uniform3fv(U("uSV"), hexLin(sn.vein)); gl.uniform3fv(U("uSA"), hexLin(sn.accent))
        gl.uniform3fv(U("uSP"), [sn.amt, sn.scale, sn.polish])
        gl.uniform1f(U("uMix"), 1); gl.uniform4f(U("uView"), 0, 0, 1, 1); gl.uniform1f(U("uZoom"), 1)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }, [ready, c, size])
    return (
        <div style={{ position: "relative", width: "100%", aspectRatio: `${IMG_W} / ${IMG_H}`, background: "#E7E5E1" }}>
            <canvas ref={cv} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block", opacity: ready ? 1 : 0, transition: "opacity .5s" }} />
            <canvas ref={ghost} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block", opacity: 0, pointerEvents: "none" }} />
            <svg viewBox={`0 0 ${IMG_W} ${IMG_H}`} preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
                {REGIONS.map((g, i) => (
                    <polygon key={i} points={g.pts.map((p) => p.join(",")).join(" ")} onClick={() => onPick(g.r)} className="ch-reg"
                        fill={active === g.r ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0)"} stroke={active === g.r ? "#fff" : "none"} strokeWidth={4} strokeDasharray={active === g.r ? "14 10" : undefined}
                        style={{ cursor: "pointer", transition: "fill .2s" }} />
                ))}
            </svg>
            <style>{`.ch-reg:hover{fill:rgba(255,255,255,0.08)}`}</style>
            {!ready && <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, color: "#888" }}>주방 사진을 불러오는 중…</div>}
        </div>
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
    const [glFail, setGlFail] = useState(false)
    const photoUrls = useMemo(() => [props.photo?.src || props.photo || PHOTO_URLS[0], props.mask?.src || props.mask || PHOTO_URLS[1], props.shade?.src || props.shade || PHOTO_URLS[2]], [props.photo, props.mask, props.shade])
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
    const md = useMemo(() => summary(combo), [combo])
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
          .filter((x, i, arr) => x.p.rel !== "same" || x.a === "top" || x.b === "top" || arr.findIndex((y) => y.p.rel === "same" && y.a !== "top" && y.b !== "top") === i)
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
    const lab11 = { fontSize: 12, letterSpacing: "0.16em", textTransform: "uppercase" as const, color: "#8A8A8A" }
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
                <div style={{ fontSize: 13, color: "#777", marginTop: 10 }}>{SCHEMES.find((s) => s.k === scheme)?.d}</div>
            </div>
        </div>
    )

    const stage = (
        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
            <div style={{ position: "relative", borderRadius: 4, overflow: "hidden", background: "#EEE" }}>
                {glFail
                    ? <Mockup c={combo} active={active} onPick={(r) => setActive((a) => (a === r ? null : r))} />
                    : <PhotoKitchen c={combo} active={active} urls={photoUrls} onFail={() => setGlFail(true)} onPick={(r) => setActive((a) => (a === r ? null : r))} />}
                {!glFail && (
                    <button onClick={() => setActive((a) => (a === "wall" ? null : "wall"))} style={{ position: "absolute", right: phone ? 10 : 16, bottom: phone ? 10 : 14, display: "flex", alignItems: "center", gap: 8, border: "none", cursor: "pointer", fontFamily: FONT, background: "rgba(255,255,255,0.86)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", borderRadius: 999, padding: "5px 12px 5px 5px", fontSize: 12, color: "#333" }}>
                        <span style={{ width: 20, height: 20, borderRadius: 999, background: combo.wall.hex, boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.12)" }} />
                        추천 벽 · {combo.wall.name}
                    </button>
                )}
                <div style={{ position: "absolute", left: phone ? 10 : 16, top: phone ? 10 : 14, display: "flex", alignItems: "center", gap: 10, background: "rgba(255,255,255,0.86)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", borderRadius: 999, padding: phone ? "4px 12px 4px 4px" : "6px 16px 6px 6px" }}>
                    <Ring v={score} size={phone ? 40 : 52} />
                    <div>
                        <div style={{ fontSize: phone ? 12 : 13, fontWeight: 600 }}>{grade(score)}</div>
                        <div style={{ fontSize: 12, color: "#777" }}>조합 점수 / 100</div>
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
                            <span style={{ fontSize: 12, color: "#8A8A8A" }}>{r.t}{r.k === baseRole ? " · 기준" : ""}</span>
                            <span style={{ fontSize: 13, fontWeight: 600, color: "#111", lineHeight: 1.3, minHeight: 34 }}>{it.name}</span>
                            <span style={{ fontSize: 12, color: "#999", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.kind === "wall" ? "추천 벽 컬러" : it.kind === "custom" ? it.sub : it.sub}</span>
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
                                        <span style={{ fontSize: 12, color: "#555" }}>{disp(s)}</span>
                                    </span>
                                </button>
                            )
                        })}
                    </div>
                </div>
            )}
            {!active && <div style={{ fontSize: 13, color: "#999" }}>사진 속 가구나 아래 카드를 누르면 그 자리에 쓸 수 있는 다른 색을 비교할 수 있어요.</div>}
        </div>
    )

    const why = (
        <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "1.1fr 1fr", gap: narrow ? 32 : 56, marginTop: narrow ? 40 : 56, paddingTop: narrow ? 32 : 44, borderTop: "1px solid rgba(0,0,0,0.1)" }}>
            <div>
                <div style={{ ...lab11, marginBottom: 14 }}>디자이너 코멘트</div>
                <div style={{ fontSize: phone ? 20 : 24, fontWeight: 500, letterSpacing: "-0.02em", marginBottom: 10 }}>{md.title}</div>
                <p style={{ fontSize: phone ? 15 : 16, lineHeight: 1.75, margin: "0 0 24px", color: "#333", wordBreak: "keep-all" }}>{md.text}</p>
                <div style={{ display: "flex", flexDirection: "column" }}>
                    {pairs.map(({ a, b, p }) => (
                        <div key={a + b} style={{ display: "flex", gap: 14, padding: "16px 0", borderTop: "1px solid rgba(0,0,0,0.07)" }}>
                            <span style={{ display: "flex", flex: "0 0 auto", marginTop: 2 }}>
                                {dot(combo[a].hex, 26, combo[a].wood)}
                                <span style={{ marginLeft: -8 }}>{dot(combo[b].hex, 26, combo[b].wood)}</span>
                            </span>
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline" }}>
                                    <span style={{ fontSize: 14, fontWeight: 600 }}>{ROLE_T[a]} · {ROLE_T[b]}</span>
                                    <span style={{ fontSize: 13, fontVariantNumeric: "tabular-nums", color: "#111" }}>{disp(p.score)}점</span>
                                </div>
                                <div style={{ height: 3, background: "rgba(0,0,0,0.07)", borderRadius: 2, margin: "8px 0 10px" }}>
                                    <div style={{ height: 3, width: `${disp(p.score)}%`, background: "#111", borderRadius: 2, transition: "width .6s cubic-bezier(.22,1,.36,1)" }} />
                                </div>
                                <div style={{ fontSize: 15, lineHeight: 1.7, color: "#444", wordBreak: "keep-all" }}>{note(a, b, combo[a], combo[b], p.rel)}</div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
            <div>
                <div style={{ ...lab11, marginBottom: 14 }}>비슷한 실제 주방</div>
                <p style={{ fontSize: 14, lineHeight: 1.65, color: "#555", margin: "0 0 16px" }}>
                    이 조합과 색 구성이 가장 비슷한 STOSA 실제 주방입니다. 눌러서 모델을 자세히 볼 수 있어요.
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
                <button onClick={apply} style={{ marginTop: 20, width: "100%", height: 50, borderRadius: 999, border: "none", background: accent, color: "#fff", fontSize: 15, cursor: "pointer", fontFamily: FONT }}>
                    {applied ? "디자인 스튜디오에 적용했어요 ↑" : "이 조합을 디자인 스튜디오에 적용하기 ↑"}
                </button>
                <div style={{ fontSize: 13, color: "#999", marginTop: 8, lineHeight: 1.6 }}>스튜디오에서는 가장 가까운 도어 마감과 상판으로 바뀝니다. 실제 색은 조명과 소재에 따라 달라 보일 수 있으니 쇼룸에서 샘플로 확인하세요.</div>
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
                <p style={{ fontSize: 15, lineHeight: 1.7, color: "#555", margin: 0, maxWidth: 440 }}>
                    마음에 드는 색 하나를 고르면 하부장·상부장·키큰장·상판·벽에 어울리는 색을 실제 주방 사진 위에 맞춰 보여드립니다. STOSA 공식 마감 {OFFICIAL.length}종과 시공 사진 {N}장을 바탕으로 했습니다.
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
    photo: { type: ControlType.Image, title: "Photo" },
    mask: { type: ControlType.Image, title: "Mask" },
    shade: { type: ControlType.Image, title: "Shade" },
})
