// Common first names in Germany (German, Turkish, Arabic, Polish, Russian, Italian and others).
// Used only after role/relative trigger words in deidentify.ts. Compact by design.
const RAW = `
Adam Adrian Agnes Alexander Alexandra Alfred Ali Alina Alexej Alice Aleksandra Amelie Ana Anastasia Andrea Andreas Andrzej Angela Angelika Anja Anke Anna Annalena Anne Annette Anni Anton Antonia Armin Arne Artur Aylin Ayse Ayşe Aysel Ahmet Ahmed Aleyna Amir Amina Asya
Barbara Bärbel Beata Beate Benedikt Benjamin Bernd Bernhard Berit Bettina Bianca Birgit Björn Boris Brigitte Burak Busra Büşra Bogdan Bozena
Can Carina Carla Carlo Carmen Carolin Caroline Carsten Celina Cem Christa Christian Christiane Christina Christine Christoph Clara Claudia Claus Cornelia Daniel Daniela Danuta David Davide Defne Deniz Denise Dennis Diana Dieter Dietmar Dirk Dmitri Dmitrij Dominik Doris Dorothea Dorota
Ebru Edith Edward Elena Elif Elisabeth Elke Ella Elmar Emel Emil Emilia Emily Emine Emma Emre Enrico Erich Erika Ernst Erwin Esra Eugen Eva Ewa Ewald Elias
Fabian Fabio Fatma Fatima Felix Ferdinand Filip Finn Florian Francesca Frank Franz Franziska Frauke Frieda Friedrich Fritz
Gabriele Galina Georg Gerda Gerhard Gertrud Gisela Giulia Giuseppe Gregor Grzegorz Gudrun Günter Günther Gül Gülsen Hakan Halina Hamza Hanna Hannah Hannelore Hans Harald Hartmut Hasan Hassan Hatice Heidi Heike Heinrich Heinz Helene Helga Helmut Hendrik Henning Henrik Herbert Hermann Hildegard Holger Horst Hüseyin Hubert
Ibrahim Igor Ilona Ilse Ina Ines Inge Ingeborg Ingo Ingrid Irina Iris Irmgard Isabel Isabella Ivan Iwona
Jacek Jakob Jan Jana Janina Janusz Jasmin Jens Jessica Joachim Jochen Johann Johanna Johannes Jonas Jörg Josef Julia Julian Juliane Jürgen Jutta Justyna
Kai Kamil Karin Karl Karla Karsten Katarzyna Katharina Kathrin Katja Kemal Kerstin Kevin Kim Klara Klaus Konrad Kristina Krzysztof Kübra Kurt
Lara Larissa Laura Lea Lena Leni Leon Leonie Lars Leyla Lieselotte Lilli Lina Linda Lisa Lothar Luca Lucas Lucia Ludwig Luisa Luise Lukas Ludmila Lutz Lydia
Magdalena Mahmut Maik Malgorzata Małgorzata Manfred Manuel Manuela Marc Marcel Marco Marcus Mareike Margarete Margot Maria Marian Marianne Marie Marina Mario Marion Marius Mark Markus Marta Martha Martin Martina Mathias Matteo Matthias Max Maximilian Mehmet Melanie Melek Melike Melissa Merve Michael Michaela Michał Michal Mia Milena Mirko Mohammed Mohammad Mohamed Monika Mustafa Murat
Nadine Nadja Natalia Natalja Natascha Nicole Niklas Nico Nikolai Nina Noah Norbert Nils Nour Nurcan
Olaf Oleg Olga Oliver Oskar Olivia Ömer Özlem Patricia Patrick Paul Paula Paulina Pawel Paweł Peter Petra Philipp Pia Piotr Pietro
Rainer Ralf Ralph Rafael Rania Regina Reinhard Reinhold Renate Rene René Richard Rita Robert Roberto Roland Rolf Roman Rosa Rosemarie Rudolf Rüdiger Ruth
Sabine Sabrina Sahin Samir Sandra Sara Sarah Saskia Sebastian Selin Selma Serkan Sergej Silke Silvia Simon Simone Sina Sofia Sonja Sophie Stefan Stefanie Steffen Stephan Susanne Svetlana Sven Swetlana Sylvia Szymon
Tanja Tatjana Thomas Thorsten Tim Timo Tobias Tom Tomasz Torsten Tuba Udo Ulf Ulla Ulrich Ulrike Ursula Ute Uwe
Valentina Vanessa Vera Veronika Viktor Viktoria Vincent Volker Walter Waltraud Werner Wiebke Wilhelm Willi Wojciech Wolfgang Yasemin Yasin Yusuf Yvonne Zehra Zeynep Zofia
Achim Adelheid Agnieszka Alessandro Alessia Anneliese Antonio Bilal Charlotte Detlef Egon Elfriede Fiona Giovanni Hans-Peter Heinz-Josef Irene Jasmina Karl-Heinz Khalid Leila Lorenzo Marlene Nadia Nikola Omar Rüya Salvatore Tamara Tülin Walentina Yildiz Zuzanna
`;
export const FIRST_NAMES = new Set(RAW.split(/\s+/).filter(Boolean));
