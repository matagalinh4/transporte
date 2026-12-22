# Imagem da aplicação: PHP 8.3 + Apache com pdo_mysql e mod_rewrite.
FROM php:8.3-apache

RUN docker-php-ext-install pdo_mysql \
    && a2enmod rewrite \
    && sed -i 's/AllowOverride None/AllowOverride All/g' /etc/apache2/apache2.conf

COPY deploy/docker-vhost.conf /etc/apache2/sites-available/000-default.conf
COPY deploy/uploads.ini /usr/local/etc/php/conf.d/zz-uploads.ini

WORKDIR /var/www/html
