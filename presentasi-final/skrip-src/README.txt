Sumber skrip presentasi Phantom Cassette (14 slide, 14 Des 2026)
Revisi 14 Des 2026: skrip slide 12 dan 13 diperpanjang (1:15 dan 1:20), lalu ditulis ulang dengan bahasa
presentasi yang lebih luwes (panjang sama); total 9:35 tempo santai.

skrip.txt           Teks skrip per slide (@@nomor|judul|durasi detik). Isi sama dengan Claude Doc
                    "Skrip Presentasi Phantom Cassette (maks. 10 menit)". Durasi di kepala tiap slide
                    sama dengan tabel "Pembagian waktu" di dokumen.
durasi.py           Perkiraan durasi bicara dari jumlah suku kata (4,5 / 5,0 / 5,5 suku kata per detik).
                    python3 durasi.py skrip.txt
add_notes.py        Menulis skrip ke speaker notes salinan PPTX (python-pptx). Header tiap notes
                    (durasi, pembicara, selesai di menit) dihitung dari durasi di skrip.txt.
                    python3 add_notes.py <final.pptx> skrip.txt <keluaran.pptx>
fix_notesmaster.py  python-pptx tidak menulis <p:notesMasterIdLst>; skrip ini menambahkannya.
                    python3 fix_notesmaster.py <keluaran.pptx> <keluaran-fix.pptx>
Setelah itu jalankan validate.py dari skill pptx dengan --original <final.pptx>.
